import { z } from 'zod';
import { EncryptedSchema, type Kdf, KdfSchema, RecordIdSchema } from '../pass-api.ts';
import {
  AAD,
  decryptBytes,
  deriveSecretBytes,
  encryptBytes,
  expandBytes,
  expandKey,
  KDF_DEFAULT,
} from './crypto.ts';
import {
  type Bytes,
  concatBytes,
  decodeBase64Url,
  encodeBase64Url,
  randomBytes,
} from './encoding.ts';

/*
 * Unlocking with a PIN on one device. The PIN alone is too short to protect anything offline, so
 * the vault key on the device is encrypted with a key made of the PIN *and* of a secret the server
 * keeps; the server releases it only to whoever proves the PIN, and forgets it after a few wrong
 * tries.
 */

/** A PIN's digits: always six, typed in a box each, unlocking once whole. */
export const PIN_LENGTH = 6;

/** Digits only, as on a phone. */
export const PinSchema = z
  .string()
  .regex(new RegExp(`^\\d{${PIN_LENGTH}}$`), `Expected ${PIN_LENGTH} digits`);

/** What a device keeps to unlock with its PIN. */
export const PinUnlockSchema = z.object({
  unlockKeyId: RecordIdSchema,
  salt: z.string().length(22),
  kdf: KdfSchema,
  /** The vault key, encrypted with the PIN and the server's secret. */
  wrapped: EncryptedSchema,
});

export type PinUnlock = z.infer<typeof PinUnlockSchema>;

/** The server's side: registering a PIN's verifier, and trading a verifier for the secret. */
export interface PinServer {
  register(verifier: string): Promise<{ id: string; secret: string }>;
  /** Throws when the verifier is wrong, or the PIN was forgotten. */
  secret(id: string, verifier: string): Promise<string>;
}

async function pinMaterial(pin: string, salt: Uint8Array, kdf: Kdf) {
  const material = await deriveSecretBytes(pin, salt, kdf);
  const verifier = encodeBase64Url(await expandBytes(material, 'ismou-pass/pin-verifier'));
  const wrapKey = (secret: string) =>
    expandKey(concatBytes(material, decodeBase64Url(secret)), 'ismou-pass/pin-key');
  return { verifier, wrapKey };
}

/** Sets a PIN up on this device: registers its verifier, wraps the vault key. */
export async function setUpPin(
  pin: string,
  vaultKey: Uint8Array,
  server: PinServer,
): Promise<PinUnlock> {
  PinSchema.parse(pin);
  const salt = randomBytes(16);
  const { verifier, wrapKey } = await pinMaterial(pin, salt, KDF_DEFAULT);
  const { id, secret } = await server.register(verifier);
  return {
    unlockKeyId: id,
    salt: encodeBase64Url(salt),
    kdf: KDF_DEFAULT,
    wrapped: await encryptBytes(await wrapKey(secret), vaultKey, AAD.vaultKeyByPin),
  };
}

/** The vault key, unwrapped with the PIN (the server counting the tries). */
export async function unlockWithPin(
  stored: PinUnlock,
  pin: string,
  server: PinServer,
): Promise<Bytes> {
  const { verifier, wrapKey } = await pinMaterial(pin, decodeBase64Url(stored.salt), stored.kdf);
  const secret = await server.secret(stored.unlockKeyId, verifier);
  return decryptBytes(await wrapKey(secret), stored.wrapped, AAD.vaultKeyByPin);
}
