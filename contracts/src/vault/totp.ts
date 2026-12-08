import { Secret, TOTP, URI } from 'otpauth';

/** A second-factor code at a moment: the code, and how long it stays valid. */
export interface TotpCode {
  code: string;
  /** Seconds each code lasts (30 most often). */
  period: number;
  /** Milliseconds before the next code. */
  remainingMs: number;
}

/**
 * The generator a login's TOTP stands for: an `otpauth://totp/…` URI, or the base32 secret alone
 * (spaces and case forgiven). `undefined` when it is neither.
 */
export function parseTotp(input: string): TOTP | undefined {
  const value = input.trim();
  if (!value) return undefined;
  try {
    if (/^otpauth:\/\//i.test(value)) {
      const parsed = URI.parse(value);
      return parsed instanceof TOTP ? parsed : undefined;
    }
    const secret = value.replace(/[\s-]/g, '').toUpperCase();
    if (!/^[A-Z2-7]+=*$/.test(secret)) return undefined;
    return new TOTP({ secret: Secret.fromBase32(secret) });
  } catch {
    return undefined;
  }
}

export function totpCode(input: string, now = Date.now()): TotpCode | undefined {
  const totp = parseTotp(input);
  if (!totp) return undefined;
  const periodMs = totp.period * 1000;
  return {
    code: totp.generate({ timestamp: now }),
    period: totp.period,
    remainingMs: periodMs - (now % periodMs),
  };
}

/** A code shown in two halves (`123 456`), easier to read and type. */
export function formatTotpCode(code: string): string {
  const half = Math.ceil(code.length / 2);
  return `${code.slice(0, half)} ${code.slice(half)}`;
}
