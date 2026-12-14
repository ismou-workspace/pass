import { IMPORT_MAX, type Item } from '../index.ts';
import {
  type DecryptedItem,
  type DecryptedSettings,
  type DecryptedVault,
  decryptSettings,
  encryptItemContent,
  encryptSettings,
  encryptVaultContent,
  type ItemContent,
  type ItemContentInput,
  ItemContentSchema,
  newRecordId,
  type SettingsContent,
  type VaultContent,
  withPasswordHistory,
} from '../vault/index.ts';
import {
  createItem,
  createVault,
  fetchSettings,
  importItems,
  saveSettings,
  updateItem,
  updateVault,
} from './pass.api.ts';

/*
 * What clients do to the vault, encrypting before anything leaves: the web's hooks and the
 * extension's background share it.
 */

function decryptedOf(item: Item, content: ItemContent): DecryptedItem {
  return {
    id: item.id,
    vaultId: item.vaultId,
    revision: item.revision,
    trashedAt: item.trashedAt,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    content,
  };
}

/** Creates an item in a vault. */
export async function createItemRecord(
  key: CryptoKey,
  vaultId: string,
  input: ItemContentInput,
): Promise<DecryptedItem> {
  const id = newRecordId();
  const content = ItemContentSchema.parse(input);
  const item = await createItem({
    id,
    vaultId,
    content: await encryptItemContent(key, id, content),
  });
  return decryptedOf(item, content);
}

export interface ItemChange {
  content?: ItemContentInput;
  vaultId?: string;
  trashed?: boolean;
}

/**
 * Changes an item, from the version it was read at (refused with a 409 when another device saved
 * it since). A login's password changed goes into its history.
 */
export async function updateItemRecord(
  key: CryptoKey,
  item: DecryptedItem,
  change: ItemChange,
): Promise<DecryptedItem> {
  const content = change.content
    ? withPasswordHistory(item.content, ItemContentSchema.parse(change.content))
    : item.content;
  const updated = await updateItem(item.id, {
    revision: item.revision,
    content: change.content ? await encryptItemContent(key, item.id, content) : undefined,
    vaultId: change.vaultId,
    trashed: change.trashed,
  });
  return decryptedOf(updated, content);
}

/** An item marked as used now (a fill, a copy): it goes first in the lists. */
export function markItemUsed(key: CryptoKey, item: DecryptedItem): Promise<DecryptedItem> {
  return updateItemRecord(key, item, {
    content: { ...item.content, lastUsedAt: new Date().toISOString() },
  });
}

/** Creates many items at once (an import), in batches the server takes. */
export async function importItemRecords(
  key: CryptoKey,
  vaultId: string,
  inputs: readonly ItemContentInput[],
  onProgress?: (done: number) => void,
): Promise<number> {
  let done = 0;
  for (let start = 0; start < inputs.length; start += IMPORT_MAX) {
    const batch = await Promise.all(
      inputs.slice(start, start + IMPORT_MAX).map(async (input) => {
        const id = newRecordId();
        return { id, vaultId, content: await encryptItemContent(key, id, input) };
      }),
    );
    await importItems({ items: batch });
    done += batch.length;
    onProgress?.(done);
  }
  return done;
}

export async function createVaultRecord(
  key: CryptoKey,
  content: VaultContent,
): Promise<DecryptedVault> {
  const id = newRecordId();
  const vault = await createVault({ id, content: await encryptVaultContent(key, id, content) });
  return { id: vault.id, revision: vault.revision, createdAt: vault.createdAt, content };
}

export async function updateVaultRecord(
  key: CryptoKey,
  vault: DecryptedVault,
  content: VaultContent,
): Promise<DecryptedVault> {
  const updated = await updateVault(vault.id, {
    revision: vault.revision,
    content: await encryptVaultContent(key, vault.id, content),
  });
  return { ...vault, revision: updated.revision, content };
}

/**
 * Changes the settings from their latest version: read, changed, saved; read again and changed
 * again when another device saved meanwhile.
 */
export async function changeSettings(
  key: CryptoKey,
  change: (current: SettingsContent) => SettingsContent,
): Promise<DecryptedSettings> {
  for (let attempt = 0; ; attempt++) {
    const current = await decryptSettings(key, await fetchSettings());
    const content = change(current.content);
    try {
      const saved = await saveSettings({
        revision: current.revision,
        content: await encryptSettings(key, content),
      });
      return { content, revision: saved.revision };
    } catch (error) {
      if (attempt >= 2 || !isConflict(error)) throw error;
    }
  }
}

/** Another device saved the same record since it was read. */
export function isConflict(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    (error as { status: unknown }).status === 409
  );
}
