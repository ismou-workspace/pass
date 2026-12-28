import { useItems, useVaults, vaultOf } from '@ismou-workspace/pass-contracts/client';
import type { DecryptedItem, DecryptedVault } from '@ismou-workspace/pass-contracts/vault';

const NONE: DecryptedItem[] = [];
const NO_VAULTS: DecryptedVault[] = [];

/** The items and vaults, decrypted, and where each item shows. */
export function useVaultItems() {
  const items = useItems();
  const vaults = useVaults();
  const vaultList = vaults.data ?? NO_VAULTS;
  return {
    items: items.data?.items ?? NONE,
    vaults: vaultList,
    vaultIdOf: (item: DecryptedItem) => vaultOf(item, vaultList),
    unreadable: items.data?.unreadable ?? 0,
    pending: items.isPending || vaults.isPending,
    error: items.data && vaults.data ? null : (items.error ?? vaults.error),
    refetch: () => {
      void items.refetch();
      void vaults.refetch();
    },
  };
}
