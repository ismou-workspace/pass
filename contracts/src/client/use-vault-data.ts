import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { IMPORT_MAX, type ItemRevision, PASS_TOPICS } from '../index.ts';
import {
  type DecryptedItem,
  type DecryptedSettings,
  type DecryptedVault,
  decryptItems,
  decryptSettings,
  decryptVaults,
  encryptVaultContent,
  type ItemContentInput,
  rememberGenerated,
  type SettingsContent,
  type VaultContent,
} from '../vault/index.ts';
import {
  deleteItems,
  deleteVault,
  emptyTrash,
  fetchItems,
  fetchSettings,
  fetchVaults,
  restoreVault,
} from './pass.api.ts';
import {
  changeItemRecords,
  changeSettings,
  createItemRecord,
  createVaultRecord,
  type ItemChange,
  importItemRecords,
  updateItemRecord,
  updateVaultRecord,
} from './vault-actions.ts';
import { useUnlockedKey, useVaultKey } from './vault-session.tsx';

/* The vault's data, decrypted on the device. Their keys are the topics: live updates refresh them. */

export const ITEMS_QUERY_KEY = [PASS_TOPICS.items] as const;
export const VAULTS_QUERY_KEY = [PASS_TOPICS.vaults] as const;
export const SETTINGS_QUERY_KEY = [PASS_TOPICS.settings] as const;

export interface VaultItems {
  items: DecryptedItem[];
  /** Items that did not decrypt (tampered with, or from a newer client). */
  unreadable: number;
}

/** Every item, the trash included, decrypted; nothing while locked. */
export function useItems() {
  const key = useVaultKey();
  return useQuery({
    queryKey: ITEMS_QUERY_KEY,
    queryFn: async ({ signal }): Promise<VaultItems> => {
      if (!key) throw new Error('The vault is locked.');
      return decryptItems(key, await fetchItems(signal));
    },
    enabled: key !== undefined,
  });
}

/** The vaults, oldest first: the first is where items without one show. */
export function useVaults() {
  const key = useVaultKey();
  return useQuery({
    queryKey: VAULTS_QUERY_KEY,
    queryFn: async ({ signal }): Promise<DecryptedVault[]> => {
      if (!key) throw new Error('The vault is locked.');
      return decryptVaults(key, await fetchVaults(signal));
    },
    enabled: key !== undefined,
  });
}

export function useSettings() {
  const key = useVaultKey();
  return useQuery({
    queryKey: SETTINGS_QUERY_KEY,
    queryFn: async ({ signal }): Promise<DecryptedSettings> => {
      if (!key) throw new Error('The vault is locked.');
      return decryptSettings(key, await fetchSettings(signal));
    },
    enabled: key !== undefined,
  });
}

/** The vault an item shows in: its own, or the first one when its own is gone. */
export function vaultOf(
  item: DecryptedItem,
  vaults: readonly DecryptedVault[],
): string | undefined {
  return vaults.some((vault) => vault.id === item.vaultId) ? item.vaultId : vaults[0]?.id;
}

function useItemsCache() {
  const queryClient = useQueryClient();
  return {
    put(item: DecryptedItem) {
      queryClient.setQueryData<VaultItems>(ITEMS_QUERY_KEY, (current) =>
        current
          ? {
              ...current,
              items: [...current.items.filter(({ id }) => id !== item.id), item],
            }
          : current,
      );
    },
    remove(itemIds: readonly string[]) {
      queryClient.setQueryData<VaultItems>(ITEMS_QUERY_KEY, (current) =>
        current
          ? { ...current, items: current.items.filter(({ id }) => !itemIds.includes(id)) }
          : current,
      );
    },
    refresh: () => queryClient.invalidateQueries({ queryKey: ITEMS_QUERY_KEY }),
  };
}

export interface SaveItemInput {
  /** The item as it was read, when it is changed rather than created. */
  item?: DecryptedItem;
  vaultId: string;
  content: ItemContentInput;
}

/** Creates or changes an item (its vault too). */
export function useSaveItem() {
  const key = useUnlockedKey();
  const cache = useItemsCache();
  return useMutation({
    mutationFn: ({ item, vaultId, content }: SaveItemInput) =>
      item
        ? updateItemRecord(key, item, {
            content,
            vaultId: vaultId === item.vaultId ? undefined : vaultId,
          })
        : createItemRecord(key, vaultId, content),
    onSuccess: (item) => {
      cache.put(item);
      void cache.refresh();
    },
  });
}

/** Changes what an item is (in the trash, in another vault) without touching its content. */
export function useChangeItem() {
  const key = useUnlockedKey();
  const cache = useItemsCache();
  return useMutation({
    mutationFn: ({ item, change }: { item: DecryptedItem; change: Omit<ItemChange, 'content'> }) =>
      updateItemRecord(key, item, change),
    onSuccess: (item) => {
      cache.put(item);
      void cache.refresh();
    },
  });
}

/** Changes many items at once (to the trash, to another vault, a favorite). */
export function useChangeItems() {
  const key = useUnlockedKey();
  const cache = useItemsCache();
  return useMutation({
    mutationFn: (changes: readonly { item: DecryptedItem; change: ItemChange }[]) =>
      changeItemRecords(key, changes),
    onSuccess: (items) => {
      for (const item of items) cache.put(item);
    },
    onSettled: () => cache.refresh(),
  });
}

/** Deletes items for good, each as it was read. */
export function useDeleteItems() {
  const cache = useItemsCache();
  return useMutation({
    mutationFn: async (items: readonly ItemRevision[]) => {
      for (let start = 0; start < items.length; start += IMPORT_MAX) {
        const batch = items.slice(start, start + IMPORT_MAX);
        await deleteItems({ items: batch.map(({ id, revision }) => ({ id, revision })) });
      }
      return items.map(({ id }) => id);
    },
    onSuccess: (itemIds) => {
      cache.remove(itemIds);
      void cache.refresh();
    },
  });
}

export function useEmptyTrash() {
  const cache = useItemsCache();
  return useMutation({ mutationFn: emptyTrash, onSuccess: () => cache.refresh() });
}

/** Imports items into a vault; `onProgress` hears how many are in. */
export function useImportItems() {
  const key = useUnlockedKey();
  const cache = useItemsCache();
  return useMutation({
    mutationFn: ({
      vaultId,
      contents,
      onProgress,
    }: {
      vaultId: string;
      contents: readonly ItemContentInput[];
      onProgress?: (done: number) => void;
    }) => importItemRecords(key, vaultId, contents, onProgress),
    onSettled: () => cache.refresh(),
  });
}

/** Creates or renames a vault. */
export function useSaveVault() {
  const key = useUnlockedKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ vault, content }: { vault?: DecryptedVault; content: VaultContent }) =>
      vault ? updateVaultRecord(key, vault, content) : createVaultRecord(key, content),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: VAULTS_QUERY_KEY }),
  });
}

/** Undoes a vault's deletion: the vault under its former id, its items out of the trash. */
export function useRestoreVault() {
  const key = useUnlockedKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ vault, items }: { vault: DecryptedVault; items: ItemRevision[] }) =>
      restoreVault(vault.id, {
        content: await encryptVaultContent(key, vault.id, vault.content),
        items,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: VAULTS_QUERY_KEY });
      await queryClient.invalidateQueries({ queryKey: ITEMS_QUERY_KEY });
    },
  });
}

/** Deletes a vault: its items go to the trash, and are answered for undoing it. */
export function useDeleteVault() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteVault,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: VAULTS_QUERY_KEY });
      await queryClient.invalidateQueries({ queryKey: ITEMS_QUERY_KEY });
    },
  });
}

/** Changes the settings from their latest version. */
export function useChangeSettings() {
  const key = useUnlockedKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: (current: SettingsContent) => SettingsContent) =>
      changeSettings(key, change),
    onSuccess: (settings) => queryClient.setQueryData(SETTINGS_QUERY_KEY, settings),
  });
}

/** Keeps a generated password that was used (copied, filled in) in the generator's history. */
export function useRememberGenerated() {
  const change = useChangeSettings();
  return (password: string, site = '') =>
    change.mutate((settings) => rememberGenerated(settings, password, site));
}
