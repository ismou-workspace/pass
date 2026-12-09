import { decodeBase64Url, encodeBase64Url, toBytes } from '@ismou-workspace/pass-contracts/vault';
import { decode } from 'cborg';
import { describe, expect, it } from 'vitest';
import {
  assertPasskey,
  createPasskey,
  derSignature,
  PASS_AAGUID,
  rpIdAllowed,
} from '../src/background/authenticator';

/** WebCrypto verifies `r || s`: DER back to it, as a relying party's library does. */
function rawSignature(der: Uint8Array): Uint8Array<ArrayBuffer> {
  const read = (at: number) => {
    const length = der[at + 1] ?? 0;
    const value = der.slice(at + 2, at + 2 + length);
    const trimmed = value[0] === 0 ? value.slice(1) : value;
    const padded = new Uint8Array(32);
    padded.set(trimmed, 32 - trimmed.length);
    return { padded, next: at + 2 + length };
  };
  const r = read(2);
  const s = read(r.next);
  const raw = new Uint8Array(64);
  raw.set(r.padded);
  raw.set(s.padded, 32);
  return raw;
}

async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', toBytes(bytes)));
}

const ORIGIN = 'https://login.example.com';
const CHALLENGE = encodeBase64Url(crypto.getRandomValues(new Uint8Array(32)));

describe('passkeys', () => {
  it('are made as a relying party expects: none attestation, the key in the authenticator data', async () => {
    const created = await createPasskey({
      rpId: 'example.com',
      rpName: 'Example',
      origin: ORIGIN,
      challenge: CHALLENGE,
      user: { id: 'dXNlcg', name: 'ada', displayName: 'Ada' },
    });
    const clientData = JSON.parse(
      new TextDecoder().decode(decodeBase64Url(created.clientDataJSON)),
    );
    expect(clientData).toEqual({
      type: 'webauthn.create',
      challenge: CHALLENGE,
      origin: ORIGIN,
      crossOrigin: false,
    });
    const attestation = decode(decodeBase64Url(created.attestationObject)) as {
      fmt: string;
      attStmt: object;
      authData: Uint8Array;
    };
    expect(attestation.fmt).toBe('none');
    expect(attestation.attStmt).toEqual({});
    const data = attestation.authData;
    expect(data.slice(0, 32)).toEqual(await sha256(new TextEncoder().encode('example.com')));
    // User present and verified, backup eligible and backed up, attested credential data.
    expect(data[32]).toBe(0x5d);
    expect(data.slice(37, 53)).toEqual(PASS_AAGUID);
    expect(data.slice(55, 71)).toEqual(decodeBase64Url(created.credentialId));
    const cose = decode(data.slice(71), { useMaps: true }) as Map<number, unknown>;
    expect(cose.get(3)).toBe(-7);
    expect(created.passkey).toMatchObject({
      rpId: 'example.com',
      userName: 'ada',
      userHandle: 'dXNlcg',
    });
  });

  it('sign what a relying party verifies with the public key it was given', async () => {
    const created = await createPasskey({
      rpId: 'example.com',
      rpName: 'Example',
      origin: ORIGIN,
      challenge: CHALLENGE,
      user: { id: 'dXNlcg', name: 'ada', displayName: 'Ada' },
    });
    const asserted = await assertPasskey(created.passkey, { origin: ORIGIN, challenge: CHALLENGE });
    const publicKey = await crypto.subtle.importKey(
      'spki',
      decodeBase64Url(created.publicKey),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    );
    const authenticatorData = decodeBase64Url(asserted.authenticatorData);
    const signed = new Uint8Array([
      ...authenticatorData,
      ...(await sha256(decodeBase64Url(asserted.clientDataJSON))),
    ]);
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      rawSignature(decodeBase64Url(asserted.signature)),
      signed,
    );
    expect(valid).toBe(true);
    expect(asserted.userHandle).toBe('dXNlcg');
    expect(authenticatorData[32]).toBe(0x1d);
  });

  it('write DER signatures, padding high bits', () => {
    const raw = new Uint8Array(64).fill(0x80);
    const der = derSignature(raw);
    expect(der[0]).toBe(0x30);
    expect(der[2]).toBe(0x02);
    expect(der[3]).toBe(33);
    expect(der[4]).toBe(0);
  });

  it('belong to a site and the domains above it, never to a public suffix', () => {
    expect(rpIdAllowed('example.com', 'https://login.example.com')).toBe(true);
    expect(rpIdAllowed('login.example.com', 'https://login.example.com')).toBe(true);
    expect(rpIdAllowed('other.com', 'https://login.example.com')).toBe(false);
    expect(rpIdAllowed('com', 'https://example.com')).toBe(false);
    expect(rpIdAllowed('github.io', 'https://ada.github.io')).toBe(false);
    expect(rpIdAllowed('example.com', 'http://example.com')).toBe(false);
    expect(rpIdAllowed('localhost', 'http://localhost:3000')).toBe(true);
    expect(rpIdAllowed('ample.com', 'https://example.com')).toBe(false);
  });
});
