import { wordlist as BIP39_FRENCH } from '@scure/bip39/wordlists/french.js';
import { long as EFF_WORDS } from '@wordlist/english-eff/long';
import { z } from 'zod';
import { randomInt } from './encoding.ts';

export const PASSPHRASE_LANGUAGES = ['en', 'fr'] as const;
export type PassphraseLanguage = (typeof PASSPHRASE_LANGUAGES)[number];

/** How passwords are generated: the settings keep the last choice. */
export const GeneratorOptionsSchema = z
  .object({
    kind: z.enum(['password', 'passphrase']).catch('passphrase'),
    length: z.number().int().min(8).max(128).catch(20),
    uppercase: z.boolean().catch(true),
    lowercase: z.boolean().catch(true),
    digits: z.boolean().catch(true),
    symbols: z.boolean().catch(true),
    /** Leaves out what reads alike (I, l, 1, O, 0). */
    avoidAmbiguous: z.boolean().catch(false),
    words: z.number().int().min(3).max(12).catch(4),
    separator: z.string().max(3).catch('-'),
    capitalize: z.boolean().catch(false),
    /** Two digits at the end. */
    includeNumber: z.boolean().catch(true),
    /** The words' language; left out, the account's. */
    wordList: z.enum(PASSPHRASE_LANGUAGES).optional().catch(undefined),
  })
  .loose();

export type GeneratorOptions = z.infer<typeof GeneratorOptionsSchema>;

export const DEFAULT_GENERATOR_OPTIONS: GeneratorOptions = GeneratorOptionsSchema.parse({});

const SETS = {
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  digits: '0123456789',
  // The symbols sites accept the most often.
  symbols: '!#$%&*+-=?@^_',
} as const;
const AMBIGUOUS = /[Il1O0o]/g;

function pick(characters: string): string {
  return characters.charAt(randomInt(characters.length));
}

/** A random password: at least one character of each set chosen, then shuffled. */
export function generatePassword(options: GeneratorOptions = DEFAULT_GENERATOR_OPTIONS): string {
  const chosen = (Object.keys(SETS) as (keyof typeof SETS)[])
    .filter((set) => options[set])
    .map((set) => (options.avoidAmbiguous ? SETS[set].replace(AMBIGUOUS, '') : SETS[set]));
  const sets = chosen.length > 0 ? chosen : [SETS.lowercase];
  const all = sets.join('');
  const characters = sets.map(pick);
  while (characters.length < options.length) characters.push(pick(all));
  // Fisher–Yates: the guaranteed characters end up anywhere.
  for (let index = characters.length - 1; index > 0; index--) {
    const other = randomInt(index + 1);
    [characters[index], characters[other]] = [characters[other] ?? '', characters[index] ?? ''];
  }
  return characters.join('');
}

/** BIP-39's French words (2,048: 11 bits each), accents removed: easier to type. */
export const FRENCH_WORDS: readonly string[] = BIP39_FRENCH.map((word) =>
  word.normalize('NFD').replace(/\p{M}+/gu, ''),
);

/**
 * How many words a passphrase holds. A French word has fewer bits than one of EFF's long list
 * (12.9), so a short French phrase gets one word more than asked.
 */
export function passphraseWordCount(
  options: GeneratorOptions,
  language: PassphraseLanguage,
): number {
  const french = (options.wordList ?? language) === 'fr';
  return french && options.words < 5 ? options.words + 1 : options.words;
}

/** Random words, maybe capitalized, maybe two digits after them. */
export function generatePassphrase(
  options: GeneratorOptions = DEFAULT_GENERATOR_OPTIONS,
  language: PassphraseLanguage = 'en',
): string {
  const list = (options.wordList ?? language) === 'fr' ? FRENCH_WORDS : EFF_WORDS;
  const words = Array.from({ length: passphraseWordCount(options, language) }, () => {
    const word = list[randomInt(list.length)] ?? '';
    return options.capitalize ? word.charAt(0).toUpperCase() + word.slice(1) : word;
  });
  if (options.includeNumber) words.push(String(10 + randomInt(90)));
  return words.join(options.separator);
}

export function generate(
  options: GeneratorOptions = DEFAULT_GENERATOR_OPTIONS,
  language: PassphraseLanguage = 'en',
): string {
  return options.kind === 'passphrase'
    ? generatePassphrase(options, language)
    : generatePassword(options);
}
