import { useUndoable } from '@ismou-workspace/app-react';
import { useDeleteVault, useRestoreVault } from '@ismou-workspace/pass-contracts/client';
import type { DecryptedVault } from '@ismou-workspace/pass-contracts/vault';
import { useMessages } from '../../translations';

/** Deletes a vault at once: its items go to the trash, and Undo brings both back. */
export function useVaultDeletion() {
  const t = useMessages();
  const { done } = useUndoable();
  const remove = useDeleteVault();
  const restore = useRestoreVault();
  return (vault: DecryptedVault, onDeleted?: () => void) =>
    remove.mutate(vault.id, {
      onSuccess: ({ items }) => {
        done({
          message: t.toasts.vaultDeleted(vault.content.name, items.length),
          undo: () => restore.mutateAsync({ vault, items }),
        });
        onDeleted?.();
      },
      onError: () => done({ message: t.toasts.failed }),
    });
}
