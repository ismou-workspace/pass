import {
  type DecryptedItem,
  passwordStrength,
  WEAK_PASSWORD_SCORE,
} from '@ismou-workspace/pass-contracts/vault';

/** The logins with a password, out of the trash: what the health page looks at. */
export function loginsWithPasswords(items: readonly DecryptedItem[]): DecryptedItem[] {
  return items.filter(
    (item) => item.trashedAt === null && item.content.type === 'login' && item.content.password,
  );
}

function passwordOf(item: DecryptedItem): string {
  return item.content.type === 'login' ? item.content.password : '';
}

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

/** The logins whose password is easy to guess. */
export async function weakLogins(items: readonly DecryptedItem[]): Promise<DecryptedItem[]> {
  const weak: DecryptedItem[] = [];
  for (const item of loginsWithPasswords(items)) {
    const content = item.content;
    const inputs = content.type === 'login' ? [content.username, content.email, content.title] : [];
    const { score } = await passwordStrength(passwordOf(item), inputs);
    if (score < WEAK_PASSWORD_SCORE) weak.push(item);
  }
  return weak;
}

const RANGE_API = 'https://api.pwnedpasswords.com/range/';

async function sha1Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

/** How many times a suffix shows in a range's answer (`SUFFIX:COUNT` lines). */
export function countInRange(range: string, suffix: string): number {
  for (const line of range.split('\n')) {
    const [candidate, count] = line.trim().split(':');
    if (candidate === suffix) return Number(count) || 0;
  }
  return 0;
}

/**
 * The logins whose password Have I Been Pwned saw in breaches, with how often. k-anonymity: only
 * the first 5 characters of each password's SHA-1 leave the device, and the answers are padded.
 */
export async function breachedLogins(
  items: readonly DecryptedItem[],
  fetchRange: (prefix: string) => Promise<string> = async (prefix) => {
    const response = await fetch(`${RANGE_API}${prefix}`, { headers: { 'Add-Padding': 'true' } });
    if (!response.ok) throw new Error(`Have I Been Pwned answered ${response.status}.`);
    return response.text();
  },
): Promise<{ item: DecryptedItem; count: number }[]> {
  const ranges = new Map<string, Promise<string>>();
  const found: { item: DecryptedItem; count: number }[] = [];
  for (const item of loginsWithPasswords(items)) {
    const hash = await sha1Hex(passwordOf(item));
    const prefix = hash.slice(0, 5);
    if (!ranges.has(prefix)) ranges.set(prefix, fetchRange(prefix));
    const count = countInRange(await (ranges.get(prefix) ?? ''), hash.slice(5));
    if (count > 0) found.push({ item, count });
  }
  return found.sort((a, b) => b.count - a.count);
}
