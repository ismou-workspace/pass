import { base32crockford } from '@scure/base';
import { argon2id } from 'hash-wasm';
import type { z } from 'zod';
import {
  type Encrypted,
  EncryptedSchema,
  type Kdf,
  type VaultKey,
  type VaultKeyInput,
  type VaultKeyUpdate,
} from '../pass-api.ts';
import {
  type Bytes,
  decodeBase64Url,
  encodeBase64Url,
  fromUtf8,
  randomBytes,
  toBytes,
  utf8,
} from './encoding.ts';

/*
 * Pass' end-to-end encryption. A random **vault key** (AES-256-GCM) encrypts everything; it is
 * kept wrapped by a key derived from the master password (Argon2id, then HKDF) and by the recovery
 * key. Every blob carries associated data naming what it is, so none can be swapped for another.
 */

/** Bitwarden's defaults for Argon2id: what Pass sets up with, and the least it accepts. */
export const KDF_DEFAULT: Kdf = {
  algorithm: 'argon2id',
  memoryKiB: 64 * 1024,
  iterations: 3,
  parallelism: 4,
};

const KEY_BYTES = 32;
const IV_BYTES = 12;
const SALT_BYTES = 16;
const BLOB_VERSION = 'v1';

/** The associated data of each kind of blob: what it is bound to. */
export const AAD = {
  item: (itemId: string) => `pass:item:${itemId}`,
  vault: (vaultId: string) => `pass:vault:${vaultId}`,
  settings: 'pass:settings',
  vaultKeyByPassword: 'pass:vault-key:password',
  vaultKeyByRecovery: 'pass:vault-key:recovery',
  vaultKeyByPin: 'pass:vault-key:pin',
  /** What the extension keeps on the device (its cache, its generator history). */
  device: (name: string) => `pass:device:${name}`,
} as const;

/** The master password is wrong (or the blob was tampered with). */
export class WrongPasswordError extends Error {
  override readonly name = 'WrongPasswordError';
  constructor() {
    super('The master password is wrong.');
  }
}

/** The recovery key is malformed or not this vault's. */
export class WrongRecoveryKeyError extends Error {
  override readonly name = 'WrongRecoveryKeyError';
  constructor() {
    super('The recovery key is wrong.');
  }
}

/** A blob that doesn't decrypt with the key and what it should be bound to. */
export class DecryptionError extends Error {
  override readonly name = 'DecryptionError';
  constructor() {
    super('Something stored could not be decrypted.');
  }
}

/** The server handed key derivation parameters weaker than Pass allows: refused. */
export class WeakKdfError extends Error {
  override readonly name = 'WeakKdfError';
  constructor() {
    super('The vault asks for a key derivation weaker than Pass allows.');
  }
}

/** The most a device accepts to spend on a key derivation. */
const KDF_MAXIMUM = { memoryKiB: 1024 * 1024, iterations: 20, parallelism: 16 };

/** Refuses parameters cheaper than the defaults (a server could otherwise weaken them). */
export function checkKdf(kdf: Kdf): void {
  if (
    kdf.algorithm !== 'argon2id' ||
    kdf.memoryKiB < KDF_DEFAULT.memoryKiB ||
    kdf.iterations < KDF_DEFAULT.iterations ||
    kdf.parallelism < 1 ||
    // Nor anything costly enough to hang a device.
    kdf.memoryKiB > KDF_MAXIMUM.memoryKiB ||
    kdf.iterations > KDF_MAXIMUM.iterations ||
    kdf.parallelism > KDF_MAXIMUM.parallelism
  ) {
    throw new WeakKdfError();
  }
}

/** A secret typed by a person, the same whatever keyboard composed its accents. */
function normalizeSecret(secret: string): string {
  return secret.normalize('NFKC');
}

/** Argon2id of a secret typed by a person (a master password, a PIN): 32 bytes. */
export async function deriveSecretBytes(
  secret: string,
  salt: Uint8Array,
  kdf: Kdf,
): Promise<Bytes> {
  checkKdf(kdf);
  const derived = await argon2id({
    password: normalizeSecret(secret),
    salt,
    parallelism: kdf.parallelism,
    iterations: kdf.iterations,
    memorySize: kdf.memoryKiB,
    hashLength: KEY_BYTES,
    outputType: 'binary',
  });
  return toBytes(derived);
}

/** An AES-256-GCM key made from key material and what it is for (HKDF-SHA-256). */
export async function expandKey(material: Uint8Array, purpose: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', toBytes(material), 'HKDF', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: utf8(purpose) },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** 32 bytes made from key material and what they are for (HKDF-SHA-256). */
export async function expandBytes(material: Uint8Array, purpose: string): Promise<Bytes> {
  const base = await crypto.subtle.importKey('raw', toBytes(material), 'HKDF', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: utf8(purpose) },
    base,
    KEY_BYTES * 8,
  );
  return new Uint8Array(bits);
}

/**
 * The vault key, usable to encrypt and decrypt. Not extractable unless asked: a script running in
 * the page could use it while the vault is unlocked, never carry it away.
 */
export function importVaultKey(raw: Uint8Array, extractable = false): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', toBytes(raw), 'AES-GCM', extractable, [
    'encrypt',
    'decrypt',
  ]);
}

export async function encryptBytes(
  key: CryptoKey,
  plaintext: Uint8Array,
  aad: string,
): Promise<Encrypted> {
  const iv = randomBytes(IV_BYTES);
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: utf8(aad) },
    key,
    toBytes(plaintext),
  );
  return `${BLOB_VERSION}.${encodeBase64Url(iv)}.${encodeBase64Url(new Uint8Array(ciphertext))}`;
}

export async function decryptBytes(key: CryptoKey, blob: string, aad: string): Promise<Bytes> {
  const [version, iv, ciphertext] = blob.split('.');
  if (version !== BLOB_VERSION || !iv || !ciphertext || !EncryptedSchema.safeParse(blob).success) {
    throw new DecryptionError();
  }
  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: decodeBase64Url(iv), additionalData: utf8(aad) },
      key,
      decodeBase64Url(ciphertext),
    );
    return new Uint8Array(plaintext);
  } catch {
    throw new DecryptionError();
  }
}

export function encryptJson(key: CryptoKey, value: unknown, aad: string): Promise<Encrypted> {
  return encryptBytes(key, utf8(JSON.stringify(value)), aad);
}

/** Decrypts a blob and checks what it holds (its defaults filled in). */
export async function decryptJson<Schema extends z.ZodType>(
  key: CryptoKey,
  blob: string,
  aad: string,
  schema: Schema,
): Promise<z.output<Schema>> {
  const plaintext = await decryptBytes(key, blob, aad);
  let value: unknown;
  try {
    value = JSON.parse(fromUtf8(plaintext));
  } catch {
    throw new DecryptionError();
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new DecryptionError();
  return parsed.data;
}

const RECOVERY_GROUP = 4;

/** The recovery key as people keep it: Crockford's base32, in groups of four (`ABCD-EFGH-…`). */
export function formatRecoveryKey(bytes: Uint8Array): string {
  const text = base32crockford.encode(bytes).replace(/=+$/, '');
  return text.match(new RegExp(`.{1,${RECOVERY_GROUP}}`, 'g'))?.join('-') ?? text;
}

/**
 * The recovery key typed back, forgiving case, spaces, dashes and look-alikes (I and L for 1, O
 * for 0); `undefined` when it can't be one.
 */
export function parseRecoveryKey(text: string): Bytes | undefined {
  const cleaned = text
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0');
  // 32 bytes are 52 characters, the last one padded: what `formatRecoveryKey` writes.
  if (cleaned.length !== 52 || /U/.test(cleaned)) return undefined;
  try {
    const bytes = base32crockford.decode(cleaned);
    return bytes.length === KEY_BYTES ? toBytes(bytes) : undefined;
  } catch {
    return undefined;
  }
}

function passwordKey(password: string, salt: Uint8Array, kdf: Kdf): Promise<CryptoKey> {
  return deriveSecretBytes(password, salt, kdf).then((bytes) =>
    expandKey(bytes, 'ismou-pass/master-key'),
  );
}

function recoveryKey(recovery: Uint8Array): Promise<CryptoKey> {
  return expandKey(recovery, 'ismou-pass/recovery-key');
}

/** What setting a vault up makes: what the server keeps, the recovery key to show, the vault key. */
export interface VaultSetup {
  input: VaultKeyInput;
  recoveryKey: string;
  vaultKey: Bytes;
}

/** Makes a vault key and wraps it with the master password and a new recovery key. */
export async function setUpVaultKey(password: string, kdf: Kdf = KDF_DEFAULT): Promise<VaultSetup> {
  const vaultKey = randomBytes(KEY_BYTES);
  const salt = randomBytes(SALT_BYTES);
  const recovery = randomBytes(KEY_BYTES);
  const input: VaultKeyInput = {
    kdf,
    salt: encodeBase64Url(salt),
    byPassword: await encryptBytes(
      await passwordKey(password, salt, kdf),
      vaultKey,
      AAD.vaultKeyByPassword,
    ),
    byRecovery: await encryptBytes(await recoveryKey(recovery), vaultKey, AAD.vaultKeyByRecovery),
  };
  return { input, recoveryKey: formatRecoveryKey(recovery), vaultKey };
}

/** The vault key, unwrapped with the master password. */
export async function unlockWithPassword(record: VaultKey, password: string): Promise<Bytes> {
  const key = await passwordKey(password, decodeBase64Url(record.salt), record.kdf);
  try {
    return await decryptBytes(key, record.byPassword, AAD.vaultKeyByPassword);
  } catch {
    throw new WrongPasswordError();
  }
}

/** The vault key, unwrapped with the recovery key. */
export async function unlockWithRecoveryKey(record: VaultKey, recovery: string): Promise<Bytes> {
  const bytes = parseRecoveryKey(recovery);
  if (!bytes) throw new WrongRecoveryKeyError();
  try {
    return await decryptBytes(await recoveryKey(bytes), record.byRecovery, AAD.vaultKeyByRecovery);
  } catch {
    throw new WrongRecoveryKeyError();
  }
}

/** The vault key wrapped by a new master password (a new salt too); the recovery key stays. */
export async function rewrapWithPassword(
  record: VaultKey,
  vaultKey: Uint8Array,
  password: string,
  kdf: Kdf = KDF_DEFAULT,
): Promise<VaultKeyUpdate> {
  const salt = randomBytes(SALT_BYTES);
  return {
    revision: record.revision,
    kdf,
    salt: encodeBase64Url(salt),
    byPassword: await encryptBytes(
      await passwordKey(password, salt, kdf),
      vaultKey,
      AAD.vaultKeyByPassword,
    ),
    byRecovery: record.byRecovery,
  };
}

/** The vault key wrapped by a new recovery key: the old one stops working. */
export async function rewrapWithNewRecoveryKey(
  record: VaultKey,
  vaultKey: Uint8Array,
): Promise<{ update: VaultKeyUpdate; recoveryKey: string }> {
  const recovery = randomBytes(KEY_BYTES);
  return {
    update: {
      revision: record.revision,
      kdf: record.kdf,
      salt: record.salt,
      byPassword: record.byPassword,
      byRecovery: await encryptBytes(await recoveryKey(recovery), vaultKey, AAD.vaultKeyByRecovery),
    },
    recoveryKey: formatRecoveryKey(recovery),
  };
}
