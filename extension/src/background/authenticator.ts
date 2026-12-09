import {
  decodeBase64Url,
  encodeBase64Url,
  type Passkey,
  randomBytes,
  toBytes,
  utf8,
} from '@ismou-workspace/pass-contracts/vault';
import { encode } from 'cborg';
import { parse } from 'tldts';

/*
 * Pass as a WebAuthn authenticator (a passkey provider): ES256 keys made and kept in the vault,
 * "none" attestation, user presence and verification (the vault is unlocked, the person chose),
 * backup eligible and backed up (the vault syncs).
 */

/** Pass' authenticator model (AAGUID), the same for every passkey it makes. */
export const PASS_AAGUID = decodeBase64Url('H2ttPD4qS36cXSqOTxt8kA');

const FLAG_USER_PRESENT = 0x01;
const FLAG_USER_VERIFIED = 0x04;
const FLAG_BACKUP_ELIGIBLE = 0x08;
const FLAG_BACKED_UP = 0x10;
const FLAG_ATTESTED_DATA = 0x40;
const ES256 = -7;

/**
 * Whether a page of `origin` may use passkeys of `rpId`: its own host or a registrable domain
 * above it (never a public suffix), over HTTPS (localhost aside, for developers).
 */
export function rpIdAllowed(rpId: string, origin: string): boolean {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  const local = url.hostname === 'localhost';
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return false;
  const id = rpId.toLowerCase();
  if (local) return id === 'localhost';
  const parsed = parse(id, { allowPrivateDomains: true });
  if (parsed.isIp || !parsed.domain) return false;
  const host = url.hostname.toLowerCase();
  return host === id || host.endsWith(`.${id}`);
}

async function sha256(bytes: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', toBytes(bytes)));
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const joined = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    joined.set(part, at);
    at += part.length;
  }
  return joined;
}

function counterBytes(counter: number): Uint8Array {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, counter);
  return bytes;
}

/** `clientDataJSON` as the browser would write it for the page. */
export function clientData(
  type: 'webauthn.create' | 'webauthn.get',
  challenge: string,
  origin: string,
): Uint8Array<ArrayBuffer> {
  return utf8(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
}

/** An ECDSA signature as WebAuthn wants it: DER, from WebCrypto's raw `r || s`. */
export function derSignature(raw: Uint8Array): Uint8Array {
  const integer = (bytes: Uint8Array) => {
    let start = 0;
    while (start < bytes.length - 1 && bytes[start] === 0) start++;
    const trimmed = bytes.slice(start);
    return (trimmed[0] ?? 0) & 0x80 ? concat(new Uint8Array([0]), trimmed) : trimmed;
  };
  const r = integer(raw.slice(0, raw.length / 2));
  const s = integer(raw.slice(raw.length / 2));
  const body = concat(new Uint8Array([0x02, r.length]), r, new Uint8Array([0x02, s.length]), s);
  return concat(new Uint8Array([0x30, body.length]), body);
}

export interface CreateInput {
  rpId: string;
  rpName: string;
  origin: string;
  /** base64url, as the page gave it. */
  challenge: string;
  user: { id: string; name: string; displayName: string };
}

export interface Created {
  passkey: Passkey;
  credentialId: string;
  clientDataJSON: string;
  attestationObject: string;
  authenticatorData: string;
  /** SPKI, base64url (`getPublicKey()`). */
  publicKey: string;
}

/** Makes a passkey for a site: its key pair, and what the page receives. */
export async function createPasskey(input: CreateInput, now = new Date()): Promise<Created> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const credentialId = randomBytes(16);
  const rawPublic = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const cose = encode(
    new Map<number, number | Uint8Array>([
      [1, 2],
      [3, ES256],
      [-1, 1],
      [-2, rawPublic.slice(1, 33)],
      [-3, rawPublic.slice(33, 65)],
    ]),
  );
  const credentialLength = new Uint8Array([0, credentialId.length]);
  const authenticatorData = concat(
    await sha256(utf8(input.rpId)),
    new Uint8Array([
      FLAG_USER_PRESENT |
        FLAG_USER_VERIFIED |
        FLAG_BACKUP_ELIGIBLE |
        FLAG_BACKED_UP |
        FLAG_ATTESTED_DATA,
    ]),
    counterBytes(0),
    PASS_AAGUID,
    credentialLength,
    credentialId,
    cose,
  );
  const attestationObject = encode({ fmt: 'none', attStmt: {}, authData: authenticatorData });
  const privateKey = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const publicKey = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
  return {
    passkey: {
      credentialId: encodeBase64Url(credentialId),
      rpId: input.rpId,
      rpName: input.rpName,
      userHandle: input.user.id,
      userName: input.user.name,
      userDisplayName: input.user.displayName,
      privateKey: encodeBase64Url(privateKey),
      algorithm: ES256,
      counter: 0,
      createdAt: now.toISOString(),
    },
    credentialId: encodeBase64Url(credentialId),
    clientDataJSON: encodeBase64Url(clientData('webauthn.create', input.challenge, input.origin)),
    attestationObject: encodeBase64Url(attestationObject),
    authenticatorData: encodeBase64Url(authenticatorData),
    publicKey: encodeBase64Url(publicKey),
  };
}

export interface Asserted {
  credentialId: string;
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
  userHandle: string;
}

/** Signs a site's challenge with one of its passkeys. */
export async function assertPasskey(
  passkey: Passkey,
  input: { origin: string; challenge: string },
): Promise<Asserted> {
  const privateKey = await crypto.subtle.importKey(
    'pkcs8',
    decodeBase64Url(passkey.privateKey),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const data = clientData('webauthn.get', input.challenge, input.origin);
  const authenticatorData = concat(
    await sha256(utf8(passkey.rpId)),
    new Uint8Array([
      FLAG_USER_PRESENT | FLAG_USER_VERIFIED | FLAG_BACKUP_ELIGIBLE | FLAG_BACKED_UP,
    ]),
    // Synced passkeys count nothing (0), as the platforms' do.
    counterBytes(0),
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      privateKey,
      concat(authenticatorData, await sha256(data)),
    ),
  );
  return {
    credentialId: passkey.credentialId,
    clientDataJSON: encodeBase64Url(data),
    authenticatorData: encodeBase64Url(authenticatorData),
    signature: encodeBase64Url(derSignature(signature)),
    userHandle: passkey.userHandle,
  };
}
