import {
  IMPORT_MAX,
  ITEM_BATCH_MAX,
  type Item,
  type ItemRevision,
  type ItemUpdate,
} from '../index.ts';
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
  changeItems,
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

/** A change as the server takes it, and the item's content after it. */
async function updateOf(
  key: CryptoKey,
  item: DecryptedItem,
  change: ItemChange,
): Promise<{ update: ItemUpdate; content: ItemContent }> {
  const content = change.content
    ? withPasswordHistory(item.content, ItemContentSchema.parse(change.content))
    : item.content;
  const update = {
    revision: item.revision,
    content: change.content ? await encryptItemContent(key, item.id, content) : undefined,
    vaultId: change.vaultId,
    trashed: change.trashed,
  };
  return { update, content };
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
  const { update, content } = await updateOf(key, item, change);
  return decryptedOf(await updateItem(item.id, update), content);
}

/**
 * Changes many items: all of a request's, or none (a request holds `ITEM_BATCH_MAX` at most).
 */
export async function changeItemRecords(
  key: CryptoKey,
  changes: readonly { item: DecryptedItem; change: ItemChange }[],
): Promise<DecryptedItem[]> {
  const changed: DecryptedItem[] = [];
  for (let start = 0; start < changes.length; start += ITEM_BATCH_MAX) {
    const batch = await Promise.all(
      changes.slice(start, start + ITEM_BATCH_MAX).map(async ({ item, change }) => ({
        id: item.id,
        ...(await updateOf(key, item, change)),
      })),
    );
    const contents = new Map(batch.map(({ id, content }) => [id, content]));
    const items = await changeItems({
      items: batch.map(({ id, update }) => ({ id, ...update })),
    });
    for (const item of items) {
      const content = contents.get(item.id);
      if (content) changed.push(decryptedOf(item, content));
    }
  }
  return changed;
}

/** An item marked as used now (a fill, a copy): it goes first in the lists. */
export function markItemUsed(key: CryptoKey, item: DecryptedItem): Promise<DecryptedItem> {
  return updateItemRecord(key, item, {
    content: { ...item.content, lastUsedAt: new Date().toISOString() },
  });
}

/**
 * Creates many items at once (an import), in batches the server takes: each is written whole or
 * not at all. Answers what was made, to undo it.
 */
export async function importItemRecords(
  key: CryptoKey,
  vaultId: string,
  inputs: readonly ItemContentInput[],
  onProgress?: (done: number) => void,
): Promise<ItemRevision[]> {
  const made: ItemRevision[] = [];
  for (let start = 0; start < inputs.length; start += IMPORT_MAX) {
    const batch = await Promise.all(
      inputs.slice(start, start + IMPORT_MAX).map(async (input) => {
        const id = newRecordId();
        return { id, vaultId, content: await encryptItemContent(key, id, input) };
      }),
    );
    const items = await importItems({ items: batch });
    made.push(...items.map(({ id, revision }) => ({ id, revision })));
    onProgress?.(start + batch.length);
  }
  return made;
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
