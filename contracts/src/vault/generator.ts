import { long as EFF_WORDS } from '@wordlist/english-eff/long';
import { z } from 'zod';
import { randomInt } from './encoding.ts';

/** How passwords are generated: the settings keep the last choice. */
export const GeneratorOptionsSchema = z
  .object({
    kind: z.enum(['password', 'passphrase']).catch('password'),
    length: z.number().int().min(8).max(128).catch(20),
    uppercase: z.boolean().catch(true),
    lowercase: z.boolean().catch(true),
    digits: z.boolean().catch(true),
    symbols: z.boolean().catch(true),
    /** Leaves out what reads alike (I, l, 1, O, 0). */
    avoidAmbiguous: z.boolean().catch(false),
    words: z.number().int().min(3).max(12).catch(5),
    separator: z.string().max(3).catch('-'),
    capitalize: z.boolean().catch(true),
    includeNumber: z.boolean().catch(true),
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

/** Words of EFF's long list (12.9 bits each), maybe capitalized, a digit added to one. */
export function generatePassphrase(options: GeneratorOptions = DEFAULT_GENERATOR_OPTIONS): string {
  const words = Array.from({ length: options.words }, () => {
    const word = EFF_WORDS[randomInt(EFF_WORDS.length)] ?? '';
    return options.capitalize ? word.charAt(0).toUpperCase() + word.slice(1) : word;
  });
  if (options.includeNumber) {
    const index = randomInt(words.length);
    words[index] = `${words[index]}${randomInt(10)}`;
  }
  return words.join(options.separator);
}

export function generate(options: GeneratorOptions = DEFAULT_GENERATOR_OPTIONS): string {
  return options.kind === 'passphrase' ? generatePassphrase(options) : generatePassword(options);
}
