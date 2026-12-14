import type { Encrypted, Item, Settings, Vault } from '../pass-api.ts';
import { AAD, DecryptionError, decryptJson, encryptJson } from './crypto.ts';
import {
  compareItems,
  type DecryptedItem,
  type ItemContentInput,
  ItemContentSchema,
} from './items.ts';
import {
  DEFAULT_SETTINGS,
  type DecryptedVault,
  type SettingsContent,
  SettingsContentSchema,
  type VaultContent,
  VaultContentSchema,
} from './records.ts';

/* The server's records, encrypted and decrypted, each bound to what it is. */

export async function decryptItem(key: CryptoKey, item: Item): Promise<DecryptedItem> {
  return {
    id: item.id,
    vaultId: item.vaultId,
    revision: item.revision,
    trashedAt: item.trashedAt,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    content: await decryptJson(key, item.content, AAD.item(item.id), ItemContentSchema),
  };
}

/**
 * Every item that decrypts, sorted (latest use, else latest change), and how many didn't (tampered with,
 * or written by a newer client): they are left out rather than failing the whole vault.
 */
export async function decryptItems(
  key: CryptoKey,
  items: readonly Item[],
): Promise<{ items: DecryptedItem[]; unreadable: number }> {
  const results = await Promise.allSettled(items.map((item) => decryptItem(key, item)));
  const decrypted = results.flatMap((result) =>
    result.status === 'fulfilled' ? [result.value] : [],
  );
  return { items: decrypted.sort(compareItems), unreadable: items.length - decrypted.length };
}

/** An item's content, checked (its defaults filled in) and encrypted for its id. */
export function encryptItemContent(
  key: CryptoKey,
  itemId: string,
  content: ItemContentInput,
): Promise<Encrypted> {
  return encryptJson(key, ItemContentSchema.parse(content), AAD.item(itemId));
}

export async function decryptVault(key: CryptoKey, vault: Vault): Promise<DecryptedVault> {
  return {
    id: vault.id,
    revision: vault.revision,
    createdAt: vault.createdAt,
    content: await decryptJson(key, vault.content, AAD.vault(vault.id), VaultContentSchema),
  };
}

/** Every vault that decrypts, oldest first (the first one is where items without one go). */
export async function decryptVaults(
  key: CryptoKey,
  vaults: readonly Vault[],
): Promise<DecryptedVault[]> {
  const results = await Promise.allSettled(vaults.map((vault) => decryptVault(key, vault)));
  return results
    .flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export function encryptVaultContent(
  key: CryptoKey,
  vaultId: string,
  content: VaultContent,
): Promise<Encrypted> {
  return encryptJson(key, VaultContentSchema.parse(content), AAD.vault(vaultId));
}

export interface DecryptedSettings {
  content: SettingsContent;
  revision: number;
}

/**
 * The settings, their defaults when none were saved yet, or when what was saved can't be read
 * (another key's, a damaged record): never a vault stuck without settings nor able to save
 * them. Their revision stays, so the next change replaces the unreadable record. A server could
 * reset them so, as it could by dropping them: they hold preferences, never secrets.
 */
export async function decryptSettings(
  key: CryptoKey,
  settings: Settings,
): Promise<DecryptedSettings> {
  if (!settings.content) return { revision: settings.revision, content: DEFAULT_SETTINGS };
  try {
    return {
      revision: settings.revision,
      content: await decryptJson(key, settings.content, AAD.settings, SettingsContentSchema),
    };
  } catch (error) {
    if (!(error instanceof DecryptionError)) throw error;
    console.warn('The saved settings could not be read: the defaults stand in for them.');
    return { revision: settings.revision, content: DEFAULT_SETTINGS };
  }
}

export function encryptSettings(key: CryptoKey, content: SettingsContent): Promise<Encrypted> {
  return encryptJson(key, SettingsContentSchema.parse(content), AAD.settings);
}
