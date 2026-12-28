import type { Digest } from './digest.ts';
import { encodeBase64Url, utf8 } from './encoding.ts';
import type { DecryptedItem } from './items.ts';
import type { SettingsContent } from './records.ts';
import { passwordStrength, type StrengthScore, WEAK_PASSWORD_SCORE } from './strength.ts';

/*
 * What is wrong with the saved passwords: found in a breach, used twice, easy to guess. Read on
 * the device; only a breach check sends anything out, and only 5 characters of a hash.
 */

/** The logins with a password, out of the trash: what health is about. */
export function loginsWithPasswords(items: readonly DecryptedItem[]): DecryptedItem[] {
  return items.filter(
    (item) => item.trashedAt === null && item.content.type === 'login' && item.content.password,
  );
}

const passwordOf = (item: DecryptedItem): string =>
  item.content.type === 'login' ? item.content.password : '';

/** Passwords shared by several logins: each group, the biggest first. */
export function reusedGroups(items: readonly DecryptedItem[]): DecryptedItem[][] {
  const byPassword = new Map<string, DecryptedItem[]>();
  for (const item of loginsWithPasswords(items)) {
    const password = passwordOf(item);
    byPassword.set(password, [...(byPassword.get(password) ?? []), item]);
  }
  return [...byPassword.values()]
    .filter((group) => group.length > 1)
    .sort((a, b) => b.length - a.length);
}

/** How many passwords are scored before `pause` lets the page breathe. */
const SCORE_SLICE = 20;

/** The logins whose password is easy to guess, with its score. */
export async function weakLogins(
  items: readonly DecryptedItem[],
  pause?: () => Promise<void>,
): Promise<{ item: DecryptedItem; score: StrengthScore }[]> {
  const weak: { item: DecryptedItem; score: StrengthScore }[] = [];
  for (const [index, item] of loginsWithPasswords(items).entries()) {
    if (pause && index > 0 && index % SCORE_SLICE === 0) await pause();
    const content = item.content;
    const inputs = content.type === 'login' ? [content.username, content.email, content.title] : [];
    const { score } = await passwordStrength(passwordOf(item), inputs);
    if (score < WEAK_PASSWORD_SCORE) weak.push({ item, score });
  }
  return weak;
}

const hex = (bytes: ArrayBuffer): string =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

/** What a breach result is bound to: it says nothing outside the encrypted settings it lives in. */
export async function passwordFingerprint(
  password: string,
  itemId: string,
  digest: Digest,
): Promise<string> {
  const hash = await digest('SHA-256', utf8(`${itemId}:${password}`));
  return encodeBase64Url(new Uint8Array(hash).slice(0, 16));
}

const RANGE_API = 'https://api.pwnedpasswords.com/range/';

/** How many times a suffix shows in a range's answer (`SUFFIX:COUNT` lines). */
export function countInRange(range: string, suffix: string): number {
  for (const line of range.split('\n')) {
    const [candidate, count] = line.trim().split(':');
    if (candidate === suffix) return Number(count) || 0;
  }
  return 0;
}

async function fetchPwnedRange(prefix: string): Promise<string> {
  const response = await fetch(`${RANGE_API}${prefix}`, { headers: { 'Add-Padding': 'true' } });
  if (!response.ok) throw new Error(`Have I Been Pwned answered ${response.status}.`);
  return response.text();
}

/**
 * The logins whose password Have I Been Pwned saw in breaches, with how often. k-anonymity: only
 * the first 5 characters of each password's SHA-1 leave the device, and the answers are padded.
 */
export async function breachedLogins(
  items: readonly DecryptedItem[],
  digest: Digest,
  fetchRange: (prefix: string) => Promise<string> = fetchPwnedRange,
): Promise<{ item: DecryptedItem; count: number }[]> {
  const ranges = new Map<string, Promise<string>>();
  const found: { item: DecryptedItem; count: number }[] = [];
  for (const item of loginsWithPasswords(items)) {
    const hash = hex(await digest('SHA-1', utf8(passwordOf(item)))).toUpperCase();
    const prefix = hash.slice(0, 5);
    const range = ranges.get(prefix) ?? fetchRange(prefix);
    ranges.set(prefix, range);
    const count = countInRange(await range, hash.slice(5));
    if (count > 0) found.push({ item, count });
  }
  return found.sort((a, b) => b.count - a.count);
}

export interface Health {
  breached: { item: DecryptedItem; count: number }[];
  reused: DecryptedItem[][];
  weak: { item: DecryptedItem; score: StrengthScore }[];
  /** Logins with nothing wrong. */
  strong: number;
  total: number;
}

/**
 * The health of the vault. An item counts once, under its worst problem: breached (by the last
 * check, while its password is the one checked), then reused, then weak.
 */
export async function healthOf(
  items: readonly DecryptedItem[],
  settings: SettingsContent,
  digest: Digest,
  pause?: () => Promise<void>,
): Promise<Health> {
  const logins = loginsWithPasswords(items);
  const checked = new Map((settings.health?.breached ?? []).map((entry) => [entry.itemId, entry]));
  const breached: Health['breached'] = [];
  for (const item of logins) {
    const result = checked.get(item.id);
    if (!result) continue;
    const fingerprint = await passwordFingerprint(passwordOf(item), item.id, digest);
    if (fingerprint === result.fingerprint) breached.push({ item, count: result.count });
  }
  breached.sort((a, b) => b.count - a.count);
  const taken = new Set(breached.map(({ item }) => item.id));
  const reused = reusedGroups(logins)
    .map((group) => group.filter((item) => !taken.has(item.id)))
    .filter((group) => group.length > 0)
    .sort((a, b) => b.length - a.length);
  for (const item of reused.flat()) taken.add(item.id);
  const weak = await weakLogins(
    logins.filter((item) => !taken.has(item.id)),
    pause,
  );
  return {
    breached,
    reused,
    weak,
    strong: logins.length - taken.size - weak.length,
    total: logins.length,
  };
}

/** The mark an item carries in a list; `null`: nothing wrong. */
export function alertOf(
  item: DecryptedItem,
  health: Health,
): 'breached' | 'reused' | 'weak' | null {
  const is = (other: DecryptedItem) => other.id === item.id;
  if (health.breached.some((entry) => is(entry.item))) return 'breached';
  if (health.reused.some((group) => group.some(is))) return 'reused';
  return health.weak.some((entry) => is(entry.item)) ? 'weak' : null;
}
