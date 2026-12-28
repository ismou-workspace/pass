import { randomUUID } from 'node:crypto';
import { fillPath } from '@ismou-workspace/contracts';
import {
  IMPORT_MAX,
  type Item,
  PASS_API_PATHS,
  UNLOCK_KEYS_MAX,
  VAULTS_MAX,
  type Vault,
} from '@ismou-workspace/pass-contracts';
import { describe, expect, it } from 'vitest';
import {
  ADA,
  blob,
  createPassTest,
  GRACE,
  json,
  PUBLIC_URL,
  VAULT_KEY,
} from './support/pass-test-app';

const itemPath = (itemId: string) => fillPath(PASS_API_PATHS.item, { itemId });
const vaultPath = (vaultId: string) => fillPath(PASS_API_PATHS.vault, { vaultId });
const unlockKeyPath = (unlockKeyId: string) => fillPath(PASS_API_PATHS.unlockKey, { unlockKeyId });

describe('vaults', () => {
  it('are changed from the revision read, and only by their own account', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    const grace = test.signIn(GRACE);
    const vaultId = await test.setUp(ada);
    await test.setUp(grace);

    const renamed = await json<Vault>(
      test.send(ada, 'PUT', vaultPath(vaultId), { revision: 0, content: blob('renamed') }),
    );
    expect(renamed).toMatchObject({ content: blob('renamed'), revision: 1 });
    const stale = { revision: 0, content: blob('stale') };
    expect((await test.send(ada, 'PUT', vaultPath(vaultId), stale)).status).toBe(409);
    expect((await test.send(grace, 'PUT', vaultPath(vaultId), stale)).status).toBe(404);
    expect((await test.send(grace, 'DELETE', vaultPath(vaultId))).status).toBe(404);
    expect((await test.send(ada, 'PUT', vaultPath(randomUUID()), stale)).status).toBe(404);
  });

  it('are created once per id, and at most VAULTS_MAX per account', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    const first = await test.setUp(ada);
    const again = await test.send(ada, 'POST', PASS_API_PATHS.vaults, {
      id: first,
      content: blob(),
    });
    expect(again.status).toBe(409);

    for (let count = 1; count < VAULTS_MAX; count++) {
      const created = await test.send(ada, 'POST', PASS_API_PATHS.vaults, {
        id: randomUUID(),
        content: blob(),
      });
      expect(created.status).toBe(201);
    }
    const over = await test.send(ada, 'POST', PASS_API_PATHS.vaults, {
      id: randomUUID(),
      content: blob(),
    });
    expect(over.status).toBe(409);
  });

  it('cannot be created before the vault key is set up', async () => {
    const test = createPassTest();
    const created = await test.send(test.signIn(ADA), 'POST', PASS_API_PATHS.vaults, {
      id: randomUUID(),
      content: blob(),
    });
    expect(created.status).toBe(409);
  });
});

describe('items in more detail', () => {
  it('move to another vault of the account, never to a stranger’s', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    const grace = test.signIn(GRACE);
    const home = await test.setUp(ada);
    const graceVault = await test.setUp(grace);
    const work = randomUUID();
    await test.send(ada, 'POST', PASS_API_PATHS.vaults, { id: work, content: blob('work') });
    const id = randomUUID();
    await test.send(ada, 'POST', PASS_API_PATHS.items, { id, vaultId: home, content: blob() });

    const moved = await json<Item>(
      test.send(ada, 'PUT', itemPath(id), { revision: 0, vaultId: work }),
    );
    expect(moved).toMatchObject({ vaultId: work, revision: 1 });
    const stolen = await test.send(ada, 'PUT', itemPath(id), { revision: 1, vaultId: graceVault });
    expect(stolen.status).toBe(404);
    const [kept] = await json<Item[]>(test.send(ada, 'GET', PASS_API_PATHS.items));
    expect(kept?.vaultId).toBe(work);
  });

  it('keep the first time they went to the trash when trashed again', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    const vaultId = await test.setUp(ada);
    const id = randomUUID();
    await test.send(ada, 'POST', PASS_API_PATHS.items, { id, vaultId, content: blob() });
    const first = await json<Item>(
      test.send(ada, 'PUT', itemPath(id), { revision: 0, trashed: true }),
    );
    test.clock.now = new Date(test.clock.now.getTime() + 24 * 60 * 60 * 1000);
    const second = await json<Item>(
      test.send(ada, 'PUT', itemPath(id), { revision: 1, trashed: true }),
    );
    // A second trashing must not give the item thirty more days.
    expect(second.trashedAt).toBe(first.trashedAt);
  });

  it('are emptied from the trash alone, for the account alone', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    const grace = test.signIn(GRACE);
    const vaultId = await test.setUp(ada);
    const graceVault = await test.setUp(grace);
    const [kept, gone] = [randomUUID(), randomUUID()];
    await test.send(ada, 'POST', PASS_API_PATHS.items, { id: kept, vaultId, content: blob() });
    await test.send(ada, 'POST', PASS_API_PATHS.items, { id: gone, vaultId, content: blob() });
    await test.send(ada, 'PUT', itemPath(gone), { revision: 0, trashed: true });
    const graceItem = randomUUID();
    await test.send(grace, 'POST', PASS_API_PATHS.items, {
      id: graceItem,
      vaultId: graceVault,
      content: blob(),
    });
    await test.send(grace, 'PUT', itemPath(graceItem), { revision: 0, trashed: true });

    expect((await test.send(ada, 'DELETE', PASS_API_PATHS.trash)).status).toBe(204);
    const left = await json<Item[]>(test.send(ada, 'GET', PASS_API_PATHS.items));
    expect(left.map(({ id }) => id)).toEqual([kept]);
    expect(await json<Item[]>(test.send(grace, 'GET', PASS_API_PATHS.items))).toHaveLength(1);
  });

  it('refuse what is not an encrypted blob or a UUID id', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    const vaultId = await test.setUp(ada);
    const post = (body: unknown) => test.send(ada, 'POST', PASS_API_PATHS.items, body);
    expect((await post({ id: randomUUID(), vaultId, content: 'my password' })).status).toBe(400);
    expect((await post({ id: 'not-a-uuid', vaultId, content: blob() })).status).toBe(400);
    expect(
      (
        await post({
          id: randomUUID(),
          vaultId,
          content: `v1.${'a'.repeat(16)}.${'b'.repeat(200_001)}`,
        })
      ).status,
    ).toBe(400);
    expect(await json<Item[]>(test.send(ada, 'GET', PASS_API_PATHS.items))).toEqual([]);
  });
});

describe('imports', () => {
  const entry = (vaultId: string, id = randomUUID()) => ({ id, vaultId, content: blob() });

  it('write nothing when one item names another account’s vault, or repeats an id', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    const vaultId = await test.setUp(ada);
    const graceVault = await test.setUp(test.signIn(GRACE));
    const send = (items: unknown[]) =>
      test.send(ada, 'POST', PASS_API_PATHS.itemsImport, { items });

    expect((await send([entry(vaultId), entry(graceVault)])).status).toBe(404);
    const twice = entry(vaultId);
    expect((await send([twice, twice])).status).toBe(409);
    expect((await send([])).status).toBe(400);
    expect((await send(Array.from({ length: IMPORT_MAX + 1 }, () => entry(vaultId)))).status).toBe(
      400,
    );
    expect(await json<Item[]>(test.send(ada, 'GET', PASS_API_PATHS.items))).toEqual([]);
  });

  it('need the vault key', async () => {
    const test = createPassTest();
    const imported = await test.send(test.signIn(ADA), 'POST', PASS_API_PATHS.itemsImport, {
      items: [entry(randomUUID())],
    });
    expect(imported.status).toBe(409);
  });
});

describe('the vault key and the settings', () => {
  it('cannot be changed before the vault is set up', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    const update = { ...VAULT_KEY, revision: 0 };
    expect((await test.send(ada, 'PUT', PASS_API_PATHS.vaultKey, update)).status).toBe(404);
    const settings = await test.send(ada, 'PUT', PASS_API_PATHS.settings, {
      content: blob(),
      revision: 0,
    });
    expect(settings.status).toBe(409);
  });

  it('refuse a salt or key derivation the clients could not use', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    const post = (patch: object) =>
      test.send(ada, 'POST', PASS_API_PATHS.vaultKey, { ...VAULT_KEY, ...patch });
    expect((await post({ salt: 'short' })).status).toBe(400);
    expect((await post({ kdf: { ...VAULT_KEY.kdf, algorithm: 'pbkdf2' } })).status).toBe(400);
    expect((await post({ kdf: { ...VAULT_KEY.kdf, parallelism: 0 } })).status).toBe(400);
    expect((await test.send(ada, 'GET', PASS_API_PATHS.vaultKey)).status).toBe(404);
  });
});

describe('PINs in more detail', () => {
  it('are kept for at most UNLOCK_KEYS_MAX devices', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    const register = (verifier: string) =>
      test.send(ada, 'POST', PASS_API_PATHS.unlockKeys, { verifier });
    for (let device = 0; device < UNLOCK_KEYS_MAX; device++) {
      expect((await register(`${device}`.padEnd(43, 'v'))).status).toBe(201);
    }
    expect((await register('z'.repeat(43))).status).toBe(409);
  });

  it('are forgotten one device at a time, for their own account only', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    const grace = test.signIn(GRACE);
    const verifier = 'v'.repeat(43);
    const register = async () =>
      (await json<{ id: string }>(test.send(ada, 'POST', PASS_API_PATHS.unlockKeys, { verifier })))
        .id;
    const [phone, laptop] = [await register(), await register()];
    const secret = (id: string) =>
      test.send(ada, 'POST', fillPath(PASS_API_PATHS.unlockKeySecret, { unlockKeyId: id }), {
        verifier,
      });

    // Grace deleting Ada's PIN changes nothing.
    await test.send(grace, 'DELETE', unlockKeyPath(phone));
    expect((await secret(phone)).status).toBe(200);
    await test.send(ada, 'DELETE', unlockKeyPath(phone));
    expect((await secret(phone)).status).toBe(404);
    expect((await secret(laptop)).status).toBe(200);
  });

  it('are refused to a stranger, and a malformed verifier', async () => {
    const test = createPassTest();
    const verifier = 'v'.repeat(43);
    const stranger = { origin: PUBLIC_URL };
    expect(
      (await test.send(stranger, 'POST', PASS_API_PATHS.unlockKeys, { verifier })).status,
    ).toBe(401);
    const ada = test.signIn(ADA);
    expect(
      (await test.send(ada, 'POST', PASS_API_PATHS.unlockKeys, { verifier: 'x' })).status,
    ).toBe(400);
  });
});
