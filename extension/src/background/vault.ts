import type { Item, Settings, Vault } from '@ismou-workspace/pass-contracts';
import {
  changeSettings,
  createItemRecord,
  fetchItems,
  fetchSettings,
  fetchVaults,
  type ItemChange,
  markItemUsed,
  PinRefusedError,
  pinServer,
  updateItemRecord,
} from '@ismou-workspace/pass-contracts/client';
import {
  DEFAULT_SETTINGS,
  type DecryptedItem,
  type DecryptedSettings,
  type DecryptedVault,
  decodeBase64Url,
  decryptItems,
  decryptSettings,
  decryptVaults,
  encodeBase64Url,
  type ItemContentInput,
  importVaultKey,
  type SettingsContent,
  unlockWithPin,
} from '@ismou-workspace/pass-contracts/vault';
import { local, preferences, session } from '../shared/storage';

/*
 * The vault, on the background's side: its key while unlocked (from the session storage the
 * pages write when they unlock), and what it holds, decrypted in memory only.
 */

/** Read again from Pass at most this often while unlocked. */
const FRESH_MS = 2 * 60 * 1000;

export interface VaultData {
  key: CryptoKey;
  items: DecryptedItem[];
  vaults: DecryptedVault[];
  settings: DecryptedSettings;
}

let key: { raw: string; crypto: CryptoKey } | undefined;
let data: { value: VaultData; at: number } | undefined;
let refreshing: Promise<VaultData | undefined> | undefined;

/** The vault key, `undefined` while locked. */
export async function vaultKey(): Promise<CryptoKey | undefined> {
  const raw = await session.get('vaultKey');
  if (!raw) {
    key = undefined;
    data = undefined;
    return undefined;
  }
  if (key?.raw !== raw) {
    key = { raw, crypto: await importVaultKey(decodeBase64Url(raw)) };
    data = undefined;
  }
  return key.crypto;
}

export async function isUnlocked(): Promise<boolean> {
  return (await vaultKey()) !== undefined;
}

/**
 * Unlocks with this browser's PIN, for a frame in a page (its menu): the frame never holds the
 * vault key, the background unwraps it and keeps it. Too many wrong PINs forget it here too.
 */
export async function unlockWithDevicePin(
  pin: string,
): Promise<{ result: 'unlocked' | 'wrong' | 'forgotten'; attemptsLeft: number }> {
  const stored = await local.get('pin');
  if (!stored) return { result: 'forgotten', attemptsLeft: 0 };
  try {
    const raw = await unlockWithPin(stored, pin, pinServer);
    await session.set('vaultKey', encodeBase64Url(raw));
    await session.set('lastActivity', Date.now());
    return { result: 'unlocked', attemptsLeft: 0 };
  } catch (error) {
    if (!(error instanceof PinRefusedError)) throw error;
    if (error.reason === 'forgotten') await local.remove('pin');
    return { result: error.reason, attemptsLeft: error.attemptsLeft };
  }
}

/** Locks: the key and everything decrypted forgotten. */
export async function lock(): Promise<void> {
  key = undefined;
  data = undefined;
  await session.remove('vaultKey', 'lastActivity', 'draft');
}

/** The vault was used: the auto-lock waits again. */
export async function touch(): Promise<void> {
  if (await session.get('vaultKey')) await session.set('lastActivity', Date.now());
}

/** Locks when the vault was left alone for the delay chosen. */
export async function checkAutoLock(): Promise<void> {
  const { autoLockMinutes } = await preferences();
  if (autoLockMinutes <= 0) return;
  const last = (await session.get('lastActivity')) ?? Date.now();
  if (Date.now() - last >= autoLockMinutes * 60_000) await lock();
}

async function decrypt(
  cryptoKey: CryptoKey,
  items: Item[],
  vaults: Vault[],
  settings: Settings,
): Promise<VaultData> {
  return {
    key: cryptoKey,
    items: (await decryptItems(cryptoKey, items)).items,
    vaults: await decryptVaults(cryptoKey, vaults),
    // Unreadable settings (a newer client's): the defaults, the vault still usable.
    settings: await decryptSettings(cryptoKey, settings).catch(() => ({
      content: DEFAULT_SETTINGS,
      revision: settings.revision,
    })),
  };
}

/** Reads the vault from Pass again: kept encrypted on the device, decrypted in memory. */
export function refreshVault(): Promise<VaultData | undefined> {
  refreshing ??= (async () => {
    try {
      const cryptoKey = await vaultKey();
      if (!cryptoKey) return undefined;
      const [items, vaults, settings] = await Promise.all([
        fetchItems(),
        fetchVaults(),
        fetchSettings(),
      ]);
      await local.set('items', items);
      await local.set('vaults', vaults);
      await local.set('settings', settings);
      const value = await decrypt(cryptoKey, items, vaults, settings);
      if (key?.crypto === cryptoKey) data = { value, at: Date.now() };
      return value;
    } finally {
      refreshing = undefined;
    }
  })();
  return refreshing;
}

/**
 * The vault decrypted, `undefined` while locked: from memory, else from the device's copy (read
 * again from Pass behind), else from Pass.
 */
export async function vaultData(): Promise<VaultData | undefined> {
  const cryptoKey = await vaultKey();
  if (!cryptoKey) return undefined;
  if (data && data.value.key === cryptoKey) {
    if (Date.now() - data.at > FRESH_MS) void refreshVault().catch(() => {});
    return data.value;
  }
  const [items, vaults, settings] = await Promise.all([
    local.get('items'),
    local.get('vaults'),
    local.get('settings'),
  ]);
  if (items && vaults && settings) {
    const value = await decrypt(cryptoKey, items, vaults, settings);
    data = { value, at: 0 };
    void refreshVault().catch(() => {});
    return value;
  }
  return refreshVault();
}

/** Forgets what was decrypted: the next read takes Pass' latest. */
export function invalidate(): void {
  data = undefined;
}

export async function createItem(
  cryptoKey: CryptoKey,
  vaultId: string,
  content: ItemContentInput,
): Promise<DecryptedItem> {
  const item = await createItemRecord(cryptoKey, vaultId, content);
  invalidate();
  void refreshVault().catch(() => {});
  return item;
}

export async function changeItem(
  cryptoKey: CryptoKey,
  item: DecryptedItem,
  change: ItemChange,
): Promise<DecryptedItem> {
  const updated = await updateItemRecord(cryptoKey, item, change);
  invalidate();
  void refreshVault().catch(() => {});
  return updated;
}

/** An item's use is written once in this long at most: a fill or a copy isn't a save. */
const USED_EVERY_MS = 60 * 60 * 1000;

/**
 * An item put to use (filled, copied): first in the lists from now on. Best effort, never in the
 * way.
 */
export async function markUsed(item: DecryptedItem): Promise<void> {
  const { lastUsedAt } = item.content;
  if (lastUsedAt && Date.now() - new Date(lastUsedAt).getTime() < USED_EVERY_MS) return;
  try {
    const cryptoKey = await vaultKey();
    if (!cryptoKey) return;
    await markItemUsed(cryptoKey, item);
    invalidate();
    void refreshVault().catch(() => {});
  } catch {
    // Another device saved it meanwhile, or the network is away: the next use marks it.
  }
}

export async function changeVaultSettings(
  cryptoKey: CryptoKey,
  change: (current: SettingsContent) => SettingsContent,
): Promise<void> {
  await changeSettings(cryptoKey, change);
  invalidate();
  void refreshVault().catch(() => {});
}
