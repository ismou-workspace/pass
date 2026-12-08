import { type DecryptedItem, emptyItemContent } from '@ismou-workspace/pass-contracts/vault';
import { describe, expect, it } from 'vitest';
import {
  breachedLogins,
  countInRange,
  reusedGroups,
  weakLogins,
} from '../src/features/health/password-health';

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
    expect(weak.map(({ id }) => id)).toEqual(['weak']);
  });

  it('asks Have I Been Pwned for 5 characters of each hash only, each prefix once', async () => {
    const asked: string[] = [];
    // SHA-1("password") = 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8.
    const found = await breachedLogins(
      [login('a', 'password'), login('b', 'password')],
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
});
