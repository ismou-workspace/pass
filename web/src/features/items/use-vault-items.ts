import { useItems, useVaults, vaultOf } from '@ismou-workspace/pass-contracts/client';
import { type DecryptedItem, matchesSearch } from '@ismou-workspace/pass-contracts/vault';
import type { ItemView } from './use-item-location';

/** Whether an item belongs in a view. */
export function inView(
  item: DecryptedItem,
  view: ItemView,
  vaultIdOf: (item: DecryptedItem) => string | undefined,
): boolean {
  if (view.kind === 'trash') return item.trashedAt !== null;
  if (item.trashedAt !== null) return false;
  switch (view.kind) {
    case 'all':
      return true;
    case 'favorites':
      return item.content.favorite;
    case 'type':
      return item.content.type === view.type;
    case 'vault':
      return vaultIdOf(item) === view.vaultId;
  }
}

/** The vault's items and vaults, decrypted, and the items a view shows, searched. */
export function useVaultItems(view?: ItemView, search = '') {
  const items = useItems();
  const vaults = useVaults();
  const all = items.data?.items ?? [];
  const vaultList = vaults.data ?? [];
  const vaultIdOf = (item: DecryptedItem) => vaultOf(item, vaultList);
  const shown = view
    ? all.filter((item) => inView(item, view, vaultIdOf) && matchesSearch(item.content, search))
    : all;
  return {
    items: all,
    shown,
    vaults: vaultList,
    vaultIdOf,
    unreadable: items.data?.unreadable ?? 0,
    pending: items.isPending || vaults.isPending,
    error: items.error ?? vaults.error,
  };
}
