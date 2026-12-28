import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GENERATOR_OPTIONS,
  duplicateOf,
  emptyItemContent,
  FRENCH_WORDS,
  generate,
  generatePassphrase,
  ItemContentSchema,
  passphraseWordCount,
  SettingsContentSchema,
  VaultContentSchema,
} from '../src/vault/index.ts';

describe('what vaults and settings hold', () => {
  it('keeps a key it does not know, and takes an unknown colour as lilac', () => {
    expect(VaultContentSchema.parse({ name: 'Home', color: 'brown', extra: 1 })).toEqual({
      name: 'Home',
      color: 'lilac',
      extra: 1,
    });
  });

  it('drops an unreadable check of breaches, not the settings', () => {
    const settings = SettingsContentSchema.parse({ health: { checkedAt: 'x' }, extra: 1 });
    expect(settings.health).toBeUndefined();
    expect(settings).toMatchObject({ neverSaveApps: [], extra: 1 });
  });
});

describe('duplicating an item', () => {
  it('copies the content, but what belongs to the original', () => {
    const login = ItemContentSchema.parse({
      ...emptyItemContent('login'),
      title: 'Mail',
      password: 'secret',
      favorite: true,
      lastUsedAt: '2026-01-01T00:00:00.000Z',
      passwordHistory: [{ password: 'old', changedAt: '2026-01-01T00:00:00.000Z' }],
      passkeys: [
        {
          credentialId: 'c',
          rpId: 'x.test',
          privateKey: 'k',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    });
    const copy = duplicateOf(login, ' (copy)');
    expect(copy).toMatchObject({
      title: 'Mail (copy)',
      password: 'secret',
      favorite: false,
      passwordHistory: [],
      passkeys: [],
    });
    expect(copy.lastUsedAt).toBeUndefined();
  });
});

describe('passphrases', () => {
  it('are four English words and two digits by default', () => {
    expect(generate()).toMatch(/^([a-z-]+-){4}\d{2}$/);
  });

  it('take 2,048 distinct French words of plain letters', () => {
    expect(new Set(FRENCH_WORDS).size).toBe(2048);
    expect(FRENCH_WORDS.every((word) => /^[a-z]+$/.test(word))).toBe(true);
  });

  it('give a short French phrase one more word', () => {
    expect(passphraseWordCount(DEFAULT_GENERATOR_OPTIONS, 'fr')).toBe(5);
    expect(passphraseWordCount({ ...DEFAULT_GENERATOR_OPTIONS, words: 5 }, 'fr')).toBe(5);
    const phrase = generatePassphrase(
      { ...DEFAULT_GENERATOR_OPTIONS, wordList: 'fr', includeNumber: false, separator: ' ' },
      'en',
    );
    expect(phrase.split(' ')).toHaveLength(5);
    expect(phrase.split(' ').every((word) => FRENCH_WORDS.includes(word))).toBe(true);
  });
});
