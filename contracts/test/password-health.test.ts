import { describe, expect, it, vi } from 'vitest';
import {
  alertOf,
  breachedLogins,
  countInRange,
  DEFAULT_SETTINGS,
  type DecryptedItem,
  emptyItemContent,
  healthOf,
  passwordFingerprint,
  reusedGroups,
  weakLogins,
  webDigest,
} from '../src/vault/index.ts';

const login = (id: string, password: string, trashedAt: string | null = null): DecryptedItem => ({
  id,
  vaultId: 'v',
  revision: 0,
  trashedAt,
  createdAt: '',
  updatedAt: '',
  content: { ...emptyItemContent('login'), title: id, password },
});

describe('password health', () => {
  it('groups the passwords used twice, the trash left out', () => {
    const items = [
      login('a', 'same'),
      login('b', 'same'),
      login('c', 'other'),
      login('d', 'same', '2026-01-01T00:00:00.000Z'),
    ];
    expect(reusedGroups(items).map((group) => group.map(({ id }) => id))).toEqual([['a', 'b']]);
  });

  it('finds the passwords easy to guess', async () => {
    const weak = await weakLogins([
      login('weak', 'password1'),
      login('strong', 'v7#Qe!m2Lz9@xP4w'),
    ]);
    expect(weak.map(({ item }) => item.id)).toEqual(['weak']);
  });

  it('asks Have I Been Pwned for 5 characters of each hash only, each prefix once', async () => {
    const asked: string[] = [];
    // SHA-1("password") = 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8.
    const found = await breachedLogins(
      [login('a', 'password'), login('b', 'password')],
      webDigest,
      async (prefix) => {
        asked.push(prefix);
        return '1E4C9B93F3F0682250B6CF8331B7EE68FD8:9545824\r\n0000000000000000000000000000000000A:0';
      },
    );
    expect(asked).toEqual(['5BAA6']);
    expect(found.map(({ item, count }) => [item.id, count])).toEqual([
      ['a', 9545824],
      ['b', 9545824],
    ]);
  });

  it('reads a range’s answer', () => {
    expect(countInRange('ABC:3\nDEF:0', 'ABC')).toBe(3);
    expect(countInRange('ABC:3', 'XYZ')).toBe(0);
  });

  it('counts each login once, under its worst problem', async () => {
    const items = [
      login('breached', 'same-v7#Qe!m2Lz9'),
      login('twin', 'same-v7#Qe!m2Lz9'),
      login('a', 'password1'),
      login('b', 'password1'),
      login('weak', 'letmein'),
      login('strong', 'v7#Qe!m2Lz9@xP4w'),
      login('changed', 'n3w-Zk8!pQ2#vL5x'),
    ];
    const found = async (id: string, password: string) => ({
      itemId: id,
      count: 3,
      fingerprint: await passwordFingerprint(password, id, webDigest),
    });
    const settings = {
      ...DEFAULT_SETTINGS,
      health: {
        checkedAt: '2026-01-01T00:00:00.000Z',
        breached: [
          await found('breached', 'same-v7#Qe!m2Lz9'),
          await found('changed', 'the password it had'),
        ],
      },
    };

    const health = await healthOf(items, settings, webDigest);

    expect(health.breached.map(({ item }) => item.id)).toEqual(['breached']);
    expect(health.reused.map((group) => group.map(({ id }) => id))).toEqual([['a', 'b'], ['twin']]);
    expect(health.weak.map(({ item }) => item.id)).toEqual(['weak']);
    expect(health).toMatchObject({ strong: 2, total: 7 });
    expect(items.map((item) => alertOf(item, health))).toEqual([
      'breached',
      'reused',
      'reused',
      'reused',
      'weak',
      null,
      null,
    ]);
  });
});

describe('the entry a phone uses', () => {
  it('works without crypto.subtle nor randomUUID', async () => {
    const random = crypto.getRandomValues.bind(crypto);
    // Stands for the phone's own hashing, taken before WebCrypto goes.
    const subtle = crypto.subtle;
    vi.stubGlobal('crypto', { getRandomValues: random });
    try {
      vi.resetModules();
      const phone = await import('../src/vault/pure.ts');
      const digest: typeof webDigest = (algorithm, bytes) => subtle.digest(algorithm, bytes);
      const item = { ...login('a', 'password1'), content: phone.emptyItemContent('login') };

      expect(phone.generate(phone.DEFAULT_GENERATOR_OPTIONS, 'fr')).toContain('-');
      expect(phone.newFieldId()).toMatch(/^[0-9a-f]{8}$/);
      expect(phone.totpCode('GEZDGNBVGY3TQOJQ', 0)?.code).toHaveLength(6);
      await expect(phone.healthOf([item], phone.DEFAULT_SETTINGS, digest)).resolves.toMatchObject({
        total: 0,
      });
      await expect(phone.passwordFingerprint('p', 'i', digest)).resolves.toHaveLength(22);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
