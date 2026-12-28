import type { Item, Settings, Vault } from '@ismou-workspace/pass-contracts';
import type { ItemContent, PinUnlock } from '@ismou-workspace/pass-contracts/vault';
import { browser } from 'wxt/browser';

/*
 * What the extension keeps. `local` stays on the device: the account's refresh token, the vault's
 * encrypted blobs, preferences; nothing readable without the vault key. `session` lives in memory
 * until the browser closes: the vault key while unlocked, which content scripts can't read
 * (Chromium and Firefox keep `session` to the extension's own pages and background).
 */

/** The Ismou account signed in, and where its Pass is. */
export interface StoredAccount {
  coreUrl: string;
  passUrl: string;
  accountId: string;
  email: string;
  name: string;
  locale: string;
  /** The core's refresh token (it rotates: saved at once after each use). */
  refreshToken: string;
}

/** The session at Pass (`Authorization: Bearer`). */
export interface StoredSession {
  token: string;
  expiresAt: string;
}

/** This device's choices. */
export interface Preferences {
  /** Locks after this many minutes without use; 0: only when the browser closes. */
  autoLockMinutes: number;
  /** Locks when the computer locks. */
  lockOnIdle: boolean;
  /** Opens the suggestions as an empty field takes the focus, when something matches. */
  showSuggestions: boolean;
  /** Proposes to save what a page sent (it always asks first). */
  offerToSave: boolean;
}

export const DEFAULT_PREFERENCES: Preferences = {
  autoLockMinutes: 240,
  lockOnIdle: true,
  showSuggestions: true,
  offerToSave: true,
};

interface LocalArea {
  account: StoredAccount;
  session: StoredSession;
  /** The vault as the server keeps it: encrypted. */
  items: Item[];
  vaults: Vault[];
  settings: Settings;
  pin: PinUnlock;
  preferences: Preferences;
  /** The core ended the grant (30 days unused): said once, until signed in again. */
  sessionOver: { coreUrl: string; email: string };
}

/** An item being typed in the popup, kept until saved, cancelled or locked. */
export interface Draft {
  /** The item being changed; none: a new one. */
  itemId?: string;
  vaultId: string;
  content: ItemContent;
}

interface SessionArea {
  /** The vault key (base64url) while unlocked. */
  vaultKey: string;
  /** When the vault was last used (auto-lock). */
  lastActivity: number;
  /** Logins pages sent, waiting for the person's answer. */
  saves: Record<string, unknown>;
  draft: Draft;
}

export const local = {
  async get<Key extends keyof LocalArea>(key: Key): Promise<LocalArea[Key] | undefined> {
    const stored = await browser.storage.local.get(key);
    return stored[key] as LocalArea[Key] | undefined;
  },
  set<Key extends keyof LocalArea>(key: Key, value: LocalArea[Key]): Promise<void> {
    return browser.storage.local.set({ [key]: value });
  },
  remove(...keys: (keyof LocalArea)[]): Promise<void> {
    return browser.storage.local.remove(keys);
  },
};

export const session = {
  async get<Key extends keyof SessionArea>(key: Key): Promise<SessionArea[Key] | undefined> {
    const stored = await browser.storage.session.get(key);
    return stored[key] as SessionArea[Key] | undefined;
  },
  set<Key extends keyof SessionArea>(key: Key, value: SessionArea[Key]): Promise<void> {
    return browser.storage.session.set({ [key]: value });
  },
  remove(...keys: (keyof SessionArea)[]): Promise<void> {
    return browser.storage.session.remove(keys);
  },
};

export async function preferences(): Promise<Preferences> {
  return { ...DEFAULT_PREFERENCES, ...(await local.get('preferences')) };
}
