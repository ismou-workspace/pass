import { defineContentScript } from 'wxt/utils/define-content-script';
import type { PasskeyResult } from '../shared/protocol';

/*
 * In the page's own world: `navigator.credentials.create/get` offered to Pass first. Pass answers
 * a credential, or hands the call back to the browser's own WebAuthn untouched (a security key, a
 * phone, a site Pass has nothing for). Nothing secret passes here: the page gets what it asked
 * for, as an authenticator would give it.
 */

const PAGE = 'ismou-pass-page';
const EXTENSION = 'ismou-pass-content';
/** The longest a request waits, whatever the page's own timeout. */
const MAX_WAIT_MS = 10 * 60 * 1000;

function toBase64Url(source: BufferSource): string {
  const bytes =
    source instanceof ArrayBuffer
      ? new Uint8Array(source)
      : new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): ArrayBuffer {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
}

let counter = 0;

/** Asks the extension (through the content script of this frame), within the request's time. */
function ask(
  kind: 'create' | 'get',
  request: unknown,
  signal?: AbortSignal | null,
): Promise<PasskeyResult> {
  return new Promise((resolve, reject) => {
    const id = `${Date.now()}-${++counter}`;
    const done = () => {
      window.removeEventListener('message', onMessage);
      signal?.removeEventListener('abort', onAbort);
      clearTimeout(timer);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.data?.source !== EXTENSION || event.data.id !== id)
        return;
      done();
      resolve(event.data.result as PasskeyResult);
    };
    const onAbort = () => {
      done();
      reject(signal?.reason ?? new DOMException('The operation was aborted.', 'AbortError'));
    };
    const timer = setTimeout(() => {
      done();
      resolve({ kind: 'fallback' });
    }, MAX_WAIT_MS);
    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener('abort', onAbort);
    window.addEventListener('message', onMessage);
    window.postMessage(
      { source: PAGE, id, kind, request },
      window.location.origin === 'null' ? '*' : window.location.origin,
    );
  });
}

/** An object the page sees as a `PublicKeyCredential`, from Pass' answer. */
function credentialOf(
  result: Extract<PasskeyResult, { kind: 'created' | 'asserted' }>,
): PublicKeyCredential {
  const rawId = fromBase64Url(result.credentialId);
  const clientDataJSON = fromBase64Url(result.clientDataJSON);
  const authenticatorData = fromBase64Url(result.authenticatorData);
  let response: AuthenticatorResponse;
  if (result.kind === 'created') {
    const attestationObject = fromBase64Url(result.attestationObject);
    const publicKey = fromBase64Url(result.publicKey);
    response = Object.create(AuthenticatorAttestationResponse.prototype, {
      clientDataJSON: { value: clientDataJSON, enumerable: true },
      attestationObject: { value: attestationObject, enumerable: true },
      getTransports: { value: () => ['internal', 'hybrid'] },
      getAuthenticatorData: { value: () => authenticatorData },
      getPublicKey: { value: () => publicKey },
      getPublicKeyAlgorithm: { value: () => -7 },
    });
  } else {
    response = Object.create(AuthenticatorAssertionResponse.prototype, {
      clientDataJSON: { value: clientDataJSON, enumerable: true },
      authenticatorData: { value: authenticatorData, enumerable: true },
      signature: { value: fromBase64Url(result.signature), enumerable: true },
      userHandle: {
        value: result.userHandle ? fromBase64Url(result.userHandle) : null,
        enumerable: true,
      },
    });
  }
  const json = () =>
    result.kind === 'created'
      ? {
          id: result.credentialId,
          rawId: result.credentialId,
          type: 'public-key',
          authenticatorAttachment: 'platform',
          clientExtensionResults: {},
          response: {
            clientDataJSON: result.clientDataJSON,
            attestationObject: result.attestationObject,
            authenticatorData: result.authenticatorData,
            publicKey: result.publicKey,
            publicKeyAlgorithm: -7,
            transports: ['internal', 'hybrid'],
          },
        }
      : {
          id: result.credentialId,
          rawId: result.credentialId,
          type: 'public-key',
          authenticatorAttachment: 'platform',
          clientExtensionResults: {},
          response: {
            clientDataJSON: result.clientDataJSON,
            authenticatorData: result.authenticatorData,
            signature: result.signature,
            userHandle: result.userHandle || undefined,
          },
        };
  return Object.create(PublicKeyCredential.prototype, {
    id: { value: result.credentialId, enumerable: true },
    rawId: { value: rawId, enumerable: true },
    type: { value: 'public-key', enumerable: true },
    authenticatorAttachment: { value: 'platform', enumerable: true },
    response: { value: response, enumerable: true },
    getClientExtensionResults: {
      value: () => (result.kind === 'created' ? { credProps: { rk: true } } : {}),
    },
    toJSON: { value: json },
  }) as PublicKeyCredential;
}

function failure(result: Extract<PasskeyResult, { kind: 'error' }>): DOMException {
  return new DOMException(result.message, result.name);
}

export default defineContentScript({
  matches: ['<all_urls>'],
  allFrames: true,
  runAt: 'document_start',
  world: 'MAIN',
  main() {
    const credentials = navigator.credentials;
    if (!credentials || typeof PublicKeyCredential === 'undefined') return;
    const create = credentials.create.bind(credentials);
    const get = credentials.get.bind(credentials);
    // Only a top frame or a frame of its own origin: a site's passkey stays its own.
    const sameOriginFrame = (() => {
      try {
        return window.top === window || window.top?.location.origin === window.location.origin;
      } catch {
        return false;
      }
    })();

    credentials.create = async (options?: CredentialCreationOptions) => {
      const publicKey = options?.publicKey;
      if (!publicKey || !sameOriginFrame) return create(options);
      const result = await ask(
        'create',
        {
          rp: { id: publicKey.rp.id, name: publicKey.rp.name },
          user: {
            id: toBase64Url(publicKey.user.id),
            name: publicKey.user.name,
            displayName: publicKey.user.displayName,
          },
          challenge: toBase64Url(publicKey.challenge),
          algorithms: publicKey.pubKeyCredParams.map((param) => param.alg),
          excludeCredentials: (publicKey.excludeCredentials ?? []).map((credential) =>
            toBase64Url(credential.id),
          ),
          origin: window.location.origin,
        },
        options?.signal,
      );
      if (result.kind === 'fallback') return create(options);
      if (result.kind === 'error') throw failure(result);
      return credentialOf(result);
    };

    credentials.get = async (options?: CredentialRequestOptions) => {
      const publicKey = options?.publicKey;
      if (!publicKey || !sameOriginFrame) return get(options);
      const result = await ask(
        'get',
        {
          rpId: publicKey.rpId,
          challenge: toBase64Url(publicKey.challenge),
          allowCredentials: (publicKey.allowCredentials ?? []).map((credential) =>
            toBase64Url(credential.id),
          ),
          conditional: options?.mediation === 'conditional',
          origin: window.location.origin,
        },
        options?.signal,
      );
      if (result.kind === 'fallback') return get(options);
      if (result.kind === 'error') throw failure(result);
      return credentialOf(result);
    };

    // Pass is an authenticator of this device, which offers passkeys in the fields themselves.
    PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = async () => true;
    PublicKeyCredential.isConditionalMediationAvailable = async () => true;
  },
});
