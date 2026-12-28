import { describe, expect, it } from 'vitest';
import { EncryptedSchema, type VaultKey } from '../src/index.ts';
import {
  AAD,
  DEFAULT_SETTINGS,
  DecryptionError,
  decryptItem,
  decryptJson,
  decryptSettings,
  decryptVault,
  emptyItemContent,
  encryptItemContent,
  encryptJson,
  encryptSettings,
  encryptVaultContent,
  formatRecoveryKey,
  generatePassphrase,
  generatePassword,
  ItemContentSchema,
  importVaultKey,
  KDF_DEFAULT,
  type PinServer,
  parseRecoveryKey,
  randomBytes,
  rewrapWithNewRecoveryKey,
  rewrapWithPassword,
  setUpPin,
  setUpVaultKey,
  unlockWithPassword,
  unlockWithPin,
  unlockWithRecoveryKey,
  WeakKdfError,
  WrongPasswordError,
  WrongRecoveryKeyError,
  withPasswordHistory,
} from '../src/vault/index.ts';

const NOW = '2026-12-09T00:00:00.000Z';

/** The record the server would keep for a setup. */
function stored(input: Omit<VaultKey, 'revision' | 'createdAt' | 'updatedAt'>): VaultKey {
  return { ...input, revision: 0, createdAt: NOW, updatedAt: NOW };
}

describe('the vault key', () => {
  it('unlocks with the master password, typed with any composition of its accents', async () => {
    const setup = await setUpVaultKey('Crème brûlée à 4 heures');
    const record = stored(setup.input);
    expect(EncryptedSchema.safeParse(record.byPassword).success).toBe(true);

    const decomposed = 'Crème brûlée à 4 heures'.normalize('NFD');
    expect(await unlockWithPassword(record, decomposed)).toEqual(setup.vaultKey);
    await expect(unlockWithPassword(record, 'crème brûlée à 4 heures')).rejects.toBeInstanceOf(
      WrongPasswordError,
    );
  });

  it('unlocks with the recovery key, however it is typed, and sets a new password', async () => {
    const setup = await setUpVaultKey('first master password');
    const record = stored(setup.input);
    const typed = setup.recoveryKey.toLowerCase().replaceAll('-', ' ');
    const raw = await unlockWithRecoveryKey(record, typed);
    expect(raw).toEqual(setup.vaultKey);

    const update = await rewrapWithPassword(record, raw, 'second master password');
    const next = stored(update);
    expect(await unlockWithPassword(next, 'second master password')).toEqual(setup.vaultKey);
    await expect(unlockWithPassword(next, 'first master password')).rejects.toBeInstanceOf(
      WrongPasswordError,
    );
    // The recovery key still works.
    expect(await unlockWithRecoveryKey(next, setup.recoveryKey)).toEqual(setup.vaultKey);
  });

  it('refuses a wrong or malformed recovery key, and an old one once replaced', async () => {
    const setup = await setUpVaultKey('a master password');
    const record = stored(setup.input);
    await expect(unlockWithRecoveryKey(record, 'ABCD')).rejects.toBeInstanceOf(
      WrongRecoveryKeyError,
    );
    const other = formatRecoveryKey(randomBytes(32));
    await expect(unlockWithRecoveryKey(record, other)).rejects.toBeInstanceOf(
      WrongRecoveryKeyError,
    );
    const { update, recoveryKey } = await rewrapWithNewRecoveryKey(record, setup.vaultKey);
    expect(await unlockWithRecoveryKey(stored(update), recoveryKey)).toEqual(setup.vaultKey);
    await expect(unlockWithRecoveryKey(stored(update), setup.recoveryKey)).rejects.toBeInstanceOf(
      WrongRecoveryKeyError,
    );
  });

  it('refuses a key derivation weaker than the defaults (a server could hand one)', async () => {
    const setup = await setUpVaultKey('a master password');
    const weakened = stored({ ...setup.input, kdf: { ...KDF_DEFAULT, memoryKiB: 1024 } });
    await expect(unlockWithPassword(weakened, 'a master password')).rejects.toBeInstanceOf(
      WeakKdfError,
    );
  });

  it('writes recovery keys people can copy, and reads them back', () => {
    const bytes = randomBytes(32);
    const text = formatRecoveryKey(bytes);
    expect(text).toMatch(/^([0-9A-Z]{4}-){12}[0-9A-Z]{4}$/);
    expect(parseRecoveryKey(text)).toEqual(bytes);
    expect(parseRecoveryKey(text.replaceAll('0', 'O').toLowerCase())).toEqual(bytes);
    expect(parseRecoveryKey('not a key')).toBeUndefined();
  });
});

describe('encrypted records', () => {
  it('bind each blob to what it is: another id refuses it', async () => {
    const key = await importVaultKey(randomBytes(32));
    const content = { ...emptyItemContent('login'), title: 'Bank', password: 'p4ss' };
    const blob = await encryptItemContent(key, 'item-a', content);
    const item = {
      id: 'item-a',
      vaultId: 'vault',
      revision: 0,
      trashedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    };
    expect((await decryptItem(key, { ...item, content: blob })).content).toMatchObject(content);
    await expect(decryptItem(key, { ...item, id: 'item-b', content: blob })).rejects.toBeInstanceOf(
      DecryptionError,
    );
  });

  it('refuses a tampered blob, and another key', async () => {
    const key = await importVaultKey(randomBytes(32));
    const blob = await encryptJson(key, { secret: 'x' }, AAD.settings);
    const flipped = `${blob.slice(0, -2)}${blob.at(-2) === 'A' ? 'B' : 'A'}${blob.at(-1)}`;
    await expect(decryptJson(key, flipped, AAD.settings, ItemContentSchema)).rejects.toThrow();
    const other = await importVaultKey(randomBytes(32));
    await expect(decryptJson(other, blob, AAD.settings, ItemContentSchema)).rejects.toBeInstanceOf(
      DecryptionError,
    );
  });

  it('reads an item written before fields were added: their defaults fill in', () => {
    expect(ItemContentSchema.parse({ type: 'login', title: 'Old' })).toMatchObject({
      title: 'Old',
      username: '',
      urls: [],
      passkeys: [],
      fields: [],
    });
  });

  it('keeps the passwords a login had, newest first', () => {
    const before = { ...emptyItemContent('login'), password: 'one' };
    const after = withPasswordHistory(before, { ...before, password: 'two' }, new Date(NOW));
    expect(after.type === 'login' && after.passwordHistory).toEqual([
      { password: 'one', changedAt: NOW },
    ]);
    expect(withPasswordHistory(after, after)).toBe(after);
  });

  it('keeps the keys a newer client wrote, through a read and a write of the item', async () => {
    const key = await importVaultKey(randomBytes(32));
    const item = {
      id: 'item-a',
      vaultId: 'vault',
      revision: 0,
      trashedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    };
    const newer = {
      ...emptyItemContent('login'),
      title: 'Bank',
      passkeyHint: 'usb',
      fields: [
        { id: 'branch', kind: 'text' as const, label: 'Branch', value: '42', colour: 'teal' },
      ],
    };
    const read = await decryptItem(key, {
      ...item,
      content: await encryptItemContent(key, 'item-a', newer),
    });
    expect(read.content).toMatchObject({ passkeyHint: 'usb', fields: [{ colour: 'teal' }] });

    // Read by this client, changed, written again: the newer keys are still there.
    const again = await decryptItem(key, {
      ...item,
      content: await encryptItemContent(key, 'item-a', { ...read.content, title: 'Bank 2' }),
    });
    expect(again.content).toMatchObject({
      title: 'Bank 2',
      passkeyHint: 'usb',
      fields: [{ colour: 'teal' }],
    });
  });

  it('keeps the keys a newer client wrote in the settings and the vaults', async () => {
    const key = await importVaultKey(randomBytes(32));
    const saved = await decryptSettings(key, {
      content: await encryptSettings(key, { ...DEFAULT_SETTINGS, theme: 'dusk' }),
      revision: 3,
    });
    expect(saved.content).toMatchObject({ theme: 'dusk' });

    const written = await encryptSettings(key, { ...saved.content, siteIcons: false });
    expect((await decryptSettings(key, { content: written, revision: 4 })).content).toMatchObject({
      theme: 'dusk',
      siteIcons: false,
    });

    const vault = await decryptVault(key, {
      id: 'vault-a',
      content: await encryptVaultContent(key, 'vault-a', {
        name: 'Home',
        color: 'blue',
        icon: 'house',
      }),
      revision: 0,
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(vault.content).toMatchObject({ name: 'Home', icon: 'house' });
  });
});

describe('the settings', () => {
  it('stand in as defaults when what was saved cannot be read, keeping its revision', async () => {
    const key = await importVaultKey(randomBytes(32));
    const other = await importVaultKey(randomBytes(32));
    const saved = await encryptJson(other, { ...DEFAULT_SETTINGS, siteIcons: false }, AAD.settings);
    expect(await decryptSettings(key, { content: saved, revision: 7 })).toEqual({
      content: DEFAULT_SETTINGS,
      revision: 7,
    });
    const own = await encryptJson(key, { ...DEFAULT_SETTINGS, siteIcons: false }, AAD.settings);
    expect((await decryptSettings(key, { content: own, revision: 8 })).content.siteIcons).toBe(
      false,
    );
  });
});

describe('unlocking with a PIN', () => {
  /** A server keeping one secret, forgetting it after 5 wrong verifiers. */
  function fakeServer(): PinServer & { attempts: number } {
    let record: { verifier: string; secret: string } | undefined;
    const server = {
      attempts: 0,
      register: async (verifier: string) => {
        const secret = 'c'.repeat(43);
        record = { verifier, secret };
        return { id: '00000000-0000-4000-8000-000000000000', secret };
      },
      secret: async (_id: string, verifier: string) => {
        if (!record) throw new Error('forgotten');
        if (record.verifier !== verifier) {
          server.attempts++;
          if (server.attempts >= 5) record = undefined;
          throw new Error('wrong');
        }
        return record.secret;
      },
    };
    return server;
  }

  it('opens with the right PIN only, the server counting the wrong ones', async () => {
    const server = fakeServer();
    const vaultKey = randomBytes(32);
    const unlock = await setUpPin('482913', vaultKey, server);
    expect(await unlockWithPin(unlock, '482913', server)).toEqual(vaultKey);
    await expect(unlockWithPin(unlock, '000000', server)).rejects.toThrow('wrong');
    expect(server.attempts).toBe(1);
  });

  it('refuses what is not a PIN', async () => {
    await expect(setUpPin('12', randomBytes(32), fakeServer())).rejects.toThrow();
    await expect(setUpPin('1234567', randomBytes(32), fakeServer())).rejects.toThrow();
    await expect(setUpPin('abcdef', randomBytes(32), fakeServer())).rejects.toThrow();
  });
});

describe('the generator', () => {
  it('makes passwords of the length asked, with every kind of character asked', () => {
    for (let run = 0; run < 50; run++) {
      const password = generatePassword({
        kind: 'password',
        length: 12,
        uppercase: true,
        lowercase: true,
        digits: true,
        symbols: true,
        avoidAmbiguous: true,
        words: 5,
        separator: '-',
        capitalize: true,
        includeNumber: true,
      });
      expect(password).toHaveLength(12);
      expect(password).toMatch(/[A-Z]/);
      expect(password).toMatch(/[a-z]/);
      expect(password).toMatch(/\d/);
      expect(password).toMatch(/[!#$%&*+\-=?@^_]/);
      expect(password).not.toMatch(/[Il1O0o]/);
    }
  });

  it('never repeats itself', () => {
    const passwords = new Set(Array.from({ length: 200 }, () => generatePassword()));
    expect(passwords.size).toBe(200);
  });

  it('makes passphrases of real words', () => {
    const passphrase = generatePassphrase({
      kind: 'passphrase',
      length: 20,
      uppercase: true,
      lowercase: true,
      digits: true,
      symbols: true,
      avoidAmbiguous: false,
      words: 4,
      separator: '.',
      capitalize: true,
      includeNumber: true,
    });
    const words = passphrase.split('.');
    expect(words).toHaveLength(5);
    for (const word of words.slice(0, -1)) expect(word).toMatch(/^[A-Z][a-z-]+$/);
    expect(words.at(-1)).toMatch(/^[1-9]\d$/);
  });
});
