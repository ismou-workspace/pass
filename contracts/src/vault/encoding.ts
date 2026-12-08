import { base64urlnopad } from '@scure/base';

/** Bytes WebCrypto takes: a view on an `ArrayBuffer` of its own. */
export type Bytes = Uint8Array<ArrayBuffer>;

/** A copy of `bytes` on an `ArrayBuffer` of its own, as WebCrypto wants it. */
export function toBytes(bytes: Uint8Array): Bytes {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

export function randomBytes(length: number): Bytes {
  return crypto.getRandomValues(new Uint8Array(length));
}

export function concatBytes(...parts: Uint8Array[]): Bytes {
  const joined = new Uint8Array(parts.reduce((total, part) => total + part.byteLength, 0));
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.byteLength;
  }
  return joined;
}

export function encodeBase64Url(bytes: Uint8Array): string {
  return base64urlnopad.encode(bytes);
}

/** Throws on anything but base64url without padding. */
export function decodeBase64Url(text: string): Bytes {
  return toBytes(base64urlnopad.decode(text));
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function utf8(text: string): Bytes {
  return encoder.encode(text);
}

export function fromUtf8(bytes: Uint8Array): string {
  return decoder.decode(bytes);
}

/** The cryptographically random integer in `[0, max)`, without modulo bias. */
export function randomInt(max: number): number {
  if (!Number.isInteger(max) || max <= 0 || max > 2 ** 32) throw new RangeError('Bad range.');
  const limit = 2 ** 32 - (2 ** 32 % max);
  const value = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(value);
    const drawn = value[0] ?? 0;
    if (drawn < limit) return drawn % max;
  }
}

/** A version 4 UUID: the ids clients choose for what they create. */
export function newRecordId(): string {
  return crypto.randomUUID();
}
