import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GENERATOR_OPTIONS,
  GeneratorOptionsSchema,
  generate,
  generatePassword,
  MASTER_PASSWORD_MIN_SCORE,
  parseTotp,
  passwordStrength,
  totpCode,
} from '../src/vault/index.ts';

describe('second-factor codes, beyond SHA-1', () => {
  // RFC 6238, Appendix B: the same test time (59 s) for each hash, 8 digits.
  const SHA1 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  const SHA256 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZA';
  const SHA512 = `${'GEZDGNBVGY3TQOJQ'.repeat(6)}GEZDGNA`;
  const uri = (secret: string, algorithm: string) =>
    `otpauth://totp/x?secret=${secret}&algorithm=${algorithm}&digits=8&period=30`;

  it('follows the RFC vectors for SHA-256 and SHA-512 from an otpauth URI', () => {
    expect(totpCode(uri(SHA1, 'SHA1'), 59_000)?.code).toBe('94287082');
    expect(totpCode(uri(SHA256, 'SHA256'), 59_000)?.code).toBe('46119246');
    expect(totpCode(uri(SHA512, 'SHA512'), 59_000)?.code).toBe('90693936');
  });

  it('honours a custom period for the countdown', () => {
    const code = totpCode(`otpauth://totp/x?secret=${SHA1}&period=60`, 90_000);
    expect(code).toMatchObject({ period: 60, remainingMs: 30_000 });
  });

  it('accepts a secret typed with dashes and refuses base32 with stray characters', () => {
    expect(parseTotp('gezd-gnbv-gy3t-qojq')).toBeDefined();
    expect(parseTotp('GEZD1')).toBeUndefined();
    expect(parseTotp('   ')).toBeUndefined();
  });
});

describe('generator options', () => {
  it('fall back field by field when what was saved is unreadable or out of range', () => {
    const options = GeneratorOptionsSchema.parse({
      kind: 'banana',
      length: 5,
      words: 99,
      symbols: 'yes',
      separator: '-----',
      unknownKey: 1,
    });
    expect(options).toMatchObject({
      kind: 'passphrase',
      length: 20,
      words: 4,
      symbols: true,
      separator: '-',
      unknownKey: 1,
    });
    expect(GeneratorOptionsSchema.parse({ length: 128 }).length).toBe(128);
  });

  it('make the longest password allowed, and one of lowercase letters when no class is picked', () => {
    const longest = generate({ ...DEFAULT_GENERATOR_OPTIONS, kind: 'password', length: 128 });
    expect(longest).toHaveLength(128);
    const none = generatePassword({
      ...DEFAULT_GENERATOR_OPTIONS,
      uppercase: false,
      lowercase: false,
      digits: false,
      symbols: false,
    });
    expect(none).toMatch(/^[a-z]{20}$/);
  });
});

describe('password strength', () => {
  it('scores a common password low and a long random one high, an empty one zero', async () => {
    expect((await passwordStrength('')).score).toBe(0);
    expect((await passwordStrength('password1')).score).toBeLessThan(MASTER_PASSWORD_MIN_SCORE);
    expect((await passwordStrength('v7#Qe!m2Lz9@xP4w')).score).toBeGreaterThanOrEqual(
      MASTER_PASSWORD_MIN_SCORE,
    );
  });

  it('counts what the user typed about themself against the password', async () => {
    const plain = await passwordStrength('ada-lovelace-1815');
    const known = await passwordStrength('ada-lovelace-1815', ['ada', 'lovelace', '1815']);
    expect(known.guessesLog10).toBeLessThan(plain.guessesLog10);
  });
});
