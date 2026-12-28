import { useUndoable } from '@ismou-workspace/app-react';
import { useSaveItem } from '@ismou-workspace/pass-contracts/client';
import type { DecryptedItem } from '@ismou-workspace/pass-contracts/vault';
import { type CopiedKind, useSecretClipboard } from '@ismou-workspace/pass-ui';
import { useMessages } from '../../translations';

/** An item is marked used once an hour at most. */
const USED_EVERY_MS = 3_600_000;
const marked = new Map<string, number>();

/** Marks an item used, when it is opened or copied: it goes first in the lists. */
export function useMarkUsed() {
  const { mutate } = useSaveItem();
  return (item: DecryptedItem) => {
    if (item.trashedAt) return;
    const last = Math.max(
      marked.get(item.id) ?? 0,
      item.content.lastUsedAt ? new Date(item.content.lastUsedAt).getTime() : 0,
    );
    if (Date.now() - last < USED_EVERY_MS) return;
    marked.set(item.id, Date.now());
    mutate({
      item,
      vaultId: item.vaultId,
      content: { ...item.content, lastUsedAt: new Date().toISOString() },
    });
  };
}

/** Copies from an item, says so, and clears the clipboard of what is secret. */
export function useItemCopy() {
  const t = useMessages();
  const { done } = useUndoable();
  const secret = useSecretClipboard(() => done({ message: t.toasts.clipboardCleared }));
  const markUsed = useMarkUsed();
  return async (item: DecryptedItem, value: string, kind: CopiedKind, label: string) => {
    if (kind === 'username') await navigator.clipboard.writeText(value);
    else await secret(value);
    done({
      message: kind === 'password' ? t.toasts.passwordCopied : t.toasts.copied(label),
    });
    markUsed(item);
  };
}
