import type { Bytes } from './encoding.ts';

/** A hash of bytes: the web's is `webDigest`, a runtime without WebCrypto gives its own. */
export type Digest = (algorithm: 'SHA-1' | 'SHA-256', bytes: Bytes) => Promise<ArrayBuffer>;

export const webDigest: Digest = (algorithm, bytes) => crypto.subtle.digest(algorithm, bytes);
