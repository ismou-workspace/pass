import {
  APP_PROTOCOL_PATHS,
  CORE_API_PATHS,
  coreIssuerUrl,
  LauncherSchema,
  NATIVE_SESSION,
  NativeSessionSchema,
  OFFLINE_ACCESS_SCOPE,
} from '@ismou-workspace/contracts';
import { encodeBase64Url, randomBytes, utf8 } from '@ismou-workspace/pass-contracts/vault';
import { z } from 'zod';

/*
 * The extension as an OAuth public client of the core (RFC 8252): the authorization code with
 * PKCE, pushed (PAR), sent back to the browser's claimed address for the extension; then native
 * sessions at Pass (RFC 8693 token exchange for a session code).
 */

/** The built-in native client every core enrolls for this extension. */
export const CLIENT_ID = 'ismou-pass-browser';
export const PASS_APP_ID = 'pass';
/** What the extension asks for: the account (its email for sign-ups), and to stay signed in. */
export const SCOPE = ['openid', OFFLINE_ACCESS_SCOPE, 'account:read'].join(' ');

const DiscoverySchema = z.object({
  issuer: z.string(),
  authorization_endpoint: z.url(),
  token_endpoint: z.url(),
  pushed_authorization_request_endpoint: z.url(),
  revocation_endpoint: z.url().optional(),
});

export type Discovery = z.infer<typeof DiscoverySchema>;

const TokensSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  id_token: z.string().optional(),
  expires_in: z.number().optional(),
});

export type Tokens = z.infer<typeof TokensSchema>;

/** The core refused (an OAuth error): `invalid_grant` means signing in again. */
export class OAuthError extends Error {
  override readonly name = 'OAuthError';
  readonly code: string;
  constructor(code: string, description?: string) {
    super(description || code);
    this.code = code;
  }
}

/** A core's address as people type it: `ismou.example.com` → `https://ismou.example.com`. */
export function normalizeCoreUrl(input: string): string {
  const trimmed = input.trim().replace(/\/+$/, '');
  const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
    throw new Error('Ismou must be reached over HTTPS.');
  }
  return url.origin + url.pathname.replace(/\/+$/, '');
}

export async function discover(coreUrl: string): Promise<Discovery> {
  const issuer = coreIssuerUrl(coreUrl);
  const response = await fetch(`${issuer.replace(/\/$/, '')}/.well-known/openid-configuration`);
  if (!response.ok) throw new Error(`No Ismou answers at ${coreUrl}.`);
  return DiscoverySchema.parse(await response.json());
}

async function form(url: string, body: Record<string, string>): Promise<unknown> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(body),
    credentials: 'omit',
  });
  const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new OAuthError(
      String(json.error ?? response.status),
      String(json.error_description ?? ''),
    );
  }
  return json;
}

async function challengeOf(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', utf8(verifier));
  return encodeBase64Url(new Uint8Array(digest));
}

/**
 * Signs an account in: the core's pages in the browser's window for it (`launchWebAuthFlow`),
 * the consent screen when something was never allowed. Answers the tokens.
 */
export async function authorize(
  discovery: Discovery,
  redirectUri: string,
  launch: (url: string) => Promise<string>,
): Promise<Tokens> {
  const verifier = encodeBase64Url(randomBytes(32));
  const state = encodeBase64Url(randomBytes(16));
  const pushed = z.object({ request_uri: z.string() }).parse(
    await form(discovery.pushed_authorization_request_endpoint, {
      client_id: CLIENT_ID,
      response_type: 'code',
      redirect_uri: redirectUri,
      scope: SCOPE,
      state,
      code_challenge: await challengeOf(verifier),
      code_challenge_method: 'S256',
      // Offline access is granted on a consent screen only (shown if anything is new).
      prompt: 'consent',
    }),
  );
  const authorization = new URL(discovery.authorization_endpoint);
  authorization.searchParams.set('client_id', CLIENT_ID);
  authorization.searchParams.set('request_uri', pushed.request_uri);
  const returned = new URL(await launch(authorization.toString()));
  const params = returned.searchParams;
  if (params.get('state') !== state)
    throw new OAuthError('invalid_state', 'The sign-in got mixed up.');
  // RFC 9207: the answer names who answers.
  const iss = params.get('iss');
  if (iss && iss !== discovery.issuer) throw new OAuthError('invalid_issuer');
  const error = params.get('error');
  if (error) throw new OAuthError(error, params.get('error_description') ?? undefined);
  const code = params.get('code');
  if (!code) throw new OAuthError('invalid_response');
  return TokensSchema.parse(
    await form(discovery.token_endpoint, {
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: CLIENT_ID,
      code_verifier: verifier,
    }),
  );
}

/** New tokens for the refresh token (which rotates: the new one replaces it at once). */
export async function refresh(discovery: Discovery, refreshToken: string): Promise<Tokens> {
  return TokensSchema.parse(
    await form(discovery.token_endpoint, {
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: CLIENT_ID,
    }),
  );
}

/** Revokes the refresh token (signing out): best effort. */
export async function revoke(discovery: Discovery, refreshToken: string): Promise<void> {
  if (!discovery.revocation_endpoint) return;
  await form(discovery.revocation_endpoint, {
    token: refreshToken,
    token_type_hint: 'refresh_token',
    client_id: CLIENT_ID,
  }).catch(() => {});
}

/** The claims of an ID token the core just gave over TLS (its signature needs no check here). */
export function idTokenClaims(idToken: string | undefined): Record<string, unknown> {
  const payload = idToken?.split('.')[1];
  if (!payload) return {};
  try {
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(json, (char) => char.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** Where Pass is, as the core's launcher names it. */
export async function findPass(coreUrl: string, accessToken: string): Promise<string> {
  const response = await fetch(new URL(CORE_API_PATHS.launcher, `${coreUrl}/`), {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
  });
  if (!response.ok) throw new Error('The Ismou launcher could not be read.');
  const launcher = LauncherSchema.parse(await response.json());
  const entry = launcher.entries.find(({ kind, id }) => kind === 'app' && id === PASS_APP_ID);
  if (!entry) throw new Error('This Ismou has no Pass: an administrator installs it first.');
  return entry.url.replace(/\/+$/, '');
}

/** Opens a session at Pass for the account: a session code from the core, redeemed by Pass. */
export async function openNativeSession(
  discovery: Discovery,
  passUrl: string,
  accessToken: string,
): Promise<{ token: string; expiresAt: string }> {
  const exchanged = TokensSchema.parse(
    await form(discovery.token_endpoint, {
      grant_type: NATIVE_SESSION.grantType,
      client_id: CLIENT_ID,
      subject_token: accessToken,
      subject_token_type: NATIVE_SESSION.accessTokenType,
      [NATIVE_SESSION.audienceParam]: PASS_APP_ID,
    }),
  );
  const response = await fetch(`${passUrl}${APP_PROTOCOL_PATHS.nativeSessions}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ code: exchanged.access_token }),
    credentials: 'omit',
  });
  if (!response.ok) throw new Error(`Pass refused the session (${response.status}).`);
  return NativeSessionSchema.parse(await response.json());
}
