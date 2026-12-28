import { APP_PROTOCOL_PATHS, AppSessionStateSchema } from '@ismou-workspace/contracts';
import { forgetPin } from '@ismou-workspace/pass-contracts/client';
import { browser } from 'wxt/browser';
import type { Status } from '../shared/protocol';
import { local, type StoredAccount, session } from '../shared/storage';
import {
  authorize,
  type Discovery,
  discover,
  findPass,
  idTokenClaims,
  normalizeCoreUrl,
  OAuthError,
  openNativeSession,
  refresh,
  revoke,
} from './oauth';

/*
 * The Ismou account of the extension. Only the background holds and uses its refresh token: it
 * rotates, and a token used twice ends the grant, so every refresh goes through one queue.
 */

/** A margin before a token's end: renewed earlier, never used expired. */
const EXPIRY_MARGIN_MS = 60_000;

let discovery: { coreUrl: string; value: Promise<Discovery> } | undefined;
let accessToken: { token: string; expiresAt: number } | undefined;
let queue: Promise<unknown> = Promise.resolve();
const listeners = new Set<() => void>();

/** Runs one token operation at a time. */
function serialized<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work, work);
  queue = next.catch(() => {});
  return next;
}

function discoveryOf(coreUrl: string): Promise<Discovery> {
  if (discovery?.coreUrl !== coreUrl) discovery = { coreUrl, value: discover(coreUrl) };
  discovery.value.catch(() => {
    discovery = undefined;
  });
  return discovery.value;
}

/** Calls `listener` when signing in or out. */
export function onAccountChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function status(): Promise<Status> {
  const account = await local.get('account');
  if (!account) return { signedIn: false, sessionOver: await local.get('sessionOver') };
  const { email, name, passUrl, locale } = account;
  return { signedIn: true, email, name, passUrl, locale };
}

/** Forgets the account on this device (its grant ended, or signing out). */
async function forget(): Promise<void> {
  accessToken = undefined;
  await local.remove('account', 'session', 'items', 'vaults', 'settings', 'pin');
  await session.remove('vaultKey', 'lastActivity', 'draft', 'saves');
  for (const listener of listeners) listener();
}

/** A valid access token of the core, refreshed when needed. */
async function coreAccessToken(): Promise<string> {
  return serialized(async () => {
    if (accessToken && accessToken.expiresAt - EXPIRY_MARGIN_MS > Date.now()) {
      return accessToken.token;
    }
    const account = await local.get('account');
    if (!account) throw new Error('Signed out.');
    let tokens: Awaited<ReturnType<typeof refresh>>;
    try {
      tokens = await refresh(await discoveryOf(account.coreUrl), account.refreshToken);
    } catch (error) {
      if (error instanceof OAuthError && error.code === 'invalid_grant') {
        await local.set('sessionOver', { coreUrl: account.coreUrl, email: account.email });
        await forget();
      }
      throw error;
    }
    await local.set('account', {
      ...account,
      refreshToken: tokens.refresh_token ?? account.refreshToken,
    });
    accessToken = {
      token: tokens.access_token,
      expiresAt: Date.now() + (tokens.expires_in ?? 300) * 1000,
    };
    return tokens.access_token;
  });
}

/** The account's language, as Pass knows it (its preferences). */
async function localeOf(passUrl: string, token: string): Promise<string | undefined> {
  const response = await fetch(`${passUrl}${APP_PROTOCOL_PATHS.session}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  }).catch(() => undefined);
  if (!response?.ok) return undefined;
  const state = AppSessionStateSchema.safeParse(await response.json());
  return state.success && state.data.status === 'authenticated'
    ? state.data.preferences.locale
    : undefined;
}

/** Signs the account in at an Ismou, then opens a session at its Pass. */
export async function signIn(coreInput: string): Promise<Status> {
  const coreUrl = normalizeCoreUrl(coreInput);
  const found = await discoveryOf(coreUrl);
  const redirectUri = browser.identity.getRedirectURL('oauth');
  const tokens = await authorize(found, redirectUri, async (url) => {
    const returned = await browser.identity.launchWebAuthFlow({ url, interactive: true });
    if (!returned) throw new Error('The sign-in was closed.');
    return returned;
  });
  if (!tokens.refresh_token) throw new Error('Ismou gave no lasting access.');
  const claims = idTokenClaims(tokens.id_token);
  const passUrl = await findPass(coreUrl, tokens.access_token);
  const opened = await openNativeSession(found, passUrl, tokens.access_token);
  const account: StoredAccount = {
    coreUrl,
    passUrl,
    accountId: String(claims.sub ?? ''),
    email: String(claims.email ?? ''),
    name: String(claims.name ?? ''),
    locale: (await localeOf(passUrl, opened.token)) ?? 'en',
    refreshToken: tokens.refresh_token,
  };
  accessToken = {
    token: tokens.access_token,
    expiresAt: Date.now() + (tokens.expires_in ?? 300) * 1000,
  };
  await local.remove('sessionOver');
  await local.set('account', account);
  await local.set('session', opened);
  for (const listener of listeners) listener();
  return status();
}

/** Signs out of this device: the refresh token revoked, everything of the account forgotten. */
export async function signOut(): Promise<void> {
  const account = await local.get('account');
  // This device's PIN goes on the server too: nothing left behind (best effort).
  const pin = await local.get('pin');
  if (pin) await forgetPin(pin.unlockKeyId).catch(() => {});
  if (account) {
    await revoke(
      await discoveryOf(account.coreUrl).catch(() => ({}) as Discovery),
      account.refreshToken,
    );
  }
  await local.remove('sessionOver');
  await forget();
}

/** The session at Pass, opened when there is none or it ends. */
export async function passSession(): Promise<{ passUrl: string; token: string }> {
  const account = await local.get('account');
  if (!account) throw new Error('Signed out.');
  const stored = await local.get('session');
  if (stored && new Date(stored.expiresAt).getTime() - EXPIRY_MARGIN_MS > Date.now()) {
    return { passUrl: account.passUrl, token: stored.token };
  }
  return renewPassSession(stored?.token ?? '');
}

/** Another session at Pass, the one given refused (it ended: a sign-out elsewhere, an expiry). */
export function renewPassSession(refused: string): Promise<{ passUrl: string; token: string }> {
  return serialized(async () => {
    const account = await local.get('account');
    if (!account) throw new Error('Signed out.');
    const stored = await local.get('session');
    // Another request renewed it meanwhile.
    if (stored && stored.token !== refused && new Date(stored.expiresAt).getTime() > Date.now()) {
      return { passUrl: account.passUrl, token: stored.token };
    }
    return { passUrl: account.passUrl, token: '' };
  }).then(async (current) => {
    if (current.token) return current;
    const account = await local.get('account');
    if (!account) throw new Error('Signed out.');
    const token = await coreAccessToken();
    const opened = await openNativeSession(
      await discoveryOf(account.coreUrl),
      account.passUrl,
      token,
    );
    await local.set('session', opened);
    return { passUrl: account.passUrl, token: opened.token };
  });
}
