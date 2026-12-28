import { useUndoable } from '@ismou-workspace/app-react';
import { ITEM_BATCH_MAX } from '@ismou-workspace/pass-contracts';
import {
  type ItemChange,
  isConflict,
  useChangeItems,
  useDeleteItems,
  useSaveItem,
  vaultOf,
} from '@ismou-workspace/pass-contracts/client';
import {
  type DecryptedItem,
  type DecryptedVault,
  duplicateOf,
} from '@ismou-workspace/pass-contracts/vault';
import { useMessages } from '../../translations';

export interface Change {
  item: DecryptedItem;
  change: ItemChange;
}

/** Every write of items: done at once, with the real way back. */
export function useItemActions(vaults: readonly DecryptedVault[]) {
  const t = useMessages();
  const { done } = useUndoable();
  const batch = useChangeItems();
  const save = useSaveItem();
  const remove = useDeleteItems();
  const nameOf = (vaultId: string | undefined) =>
    vaults.find((vault) => vault.id === vaultId)?.content.name ?? '';
  const fail = () => done({ message: t.toasts.failed });

  /** Changes them, in as many requests as it takes; answers those that passed. */
  async function apply(changes: readonly Change[]): Promise<DecryptedItem[]> {
    const changed: DecryptedItem[] = [];
    for (let start = 0; start < changes.length; start += ITEM_BATCH_MAX) {
      try {
        changed.push(...(await batch.mutateAsync(changes.slice(start, start + ITEM_BATCH_MAX))));
      } catch (error) {
        if (changed.length === 0) throw error;
        break;
      }
    }
    return changed;
  }

  /** An inverse, which another device's change since makes impossible. */
  const inverse = (run: () => Promise<unknown>) => async () => {
    try {
      await run();
    } catch (error) {
      if (isConflict(error)) throw new Error(t.toasts.conflict);
      throw error;
    }
  };

  async function change(
    changes: readonly Change[],
    back: (changed: DecryptedItem, before: DecryptedItem) => ItemChange,
    message: (count: number) => string,
  ): Promise<void> {
    if (changes.length === 0) return;
    const before = new Map(changes.map(({ item }) => [item.id, item]));
    try {
      const changed = await apply(changes);
      done({
        message: message(changed.length),
        undo: inverse(() =>
          apply(
            changed.map((item) => ({
              item,
              change: back(item, before.get(item.id) as DecryptedItem),
            })),
          ),
        ),
      });
    } catch {
      fail();
    }
  }

  const each = (items: readonly DecryptedItem[], of: ItemChange) =>
    items.map((item) => ({ item, change: of }));

  return {
    trash: (items: readonly DecryptedItem[]) =>
      change(each(items, { trashed: true }), () => ({ trashed: false }), t.toasts.trashed),
    /** An item whose vault is gone comes back into the first one. */
    restore: (items: readonly DecryptedItem[]) =>
      change(
        items.map((item) => {
          const vaultId = vaultOf(item, vaults);
          return {
            item,
            change: {
              trashed: false,
              ...(vaultId && vaultId !== item.vaultId && { vaultId }),
            },
          };
        }),
        () => ({ trashed: true }),
        (count) => t.toasts.restored(count, nameOf(items[0] && vaultOf(items[0], vaults))),
      ),
    move: (items: readonly DecryptedItem[], vaultId: string) =>
      change(
        each(
          items.filter((item) => item.vaultId !== vaultId),
          { vaultId },
        ),
        (_, before) => ({ vaultId: before.vaultId }),
        () => t.toasts.moved(nameOf(vaultId)),
      ),
    favourite: (items: readonly DecryptedItem[], favorite: boolean) =>
      change(
        items
          .filter((item) => item.content.favorite !== favorite)
          .map((item) => ({ item, change: { content: { ...item.content, favorite } } })),
        (_, before) => ({ content: before.content }),
        () => (favorite ? t.toasts.favourite : t.toasts.unfavourite),
      ),
    /** Removes an Android app's address from a login. */
    unlinkApp: (item: DecryptedItem, url: string) =>
      item.content.type === 'login'
        ? change(
            [
              {
                item,
                change: {
                  content: {
                    ...item.content,
                    urls: item.content.urls.filter((other) => other !== url),
                  },
                },
              },
            ],
            (_, before) => ({ content: before.content }),
            () => t.toasts.appUnlinked,
          )
        : Promise.resolve(),
    async duplicate(item: DecryptedItem) {
      try {
        const copy = await save.mutateAsync({
          vaultId: vaultOf(item, vaults) ?? item.vaultId,
          content: duplicateOf(item.content, t.actions.copySuffix),
        });
        done({
          message: t.toasts.duplicated,
          undo: inverse(() => remove.mutateAsync([copy])),
        });
      } catch {
        fail();
      }
    },
    /** For good: asked before, never undone. */
    async erase(items: readonly DecryptedItem[]) {
      try {
        await remove.mutateAsync(items);
        done({ message: t.toasts.deleted(items.length) });
      } catch {
        fail();
      }
    },
    change,
  };
}
