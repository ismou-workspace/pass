import {
  useChangeItem,
  useDeleteItems,
  useRememberGenerated,
  useSaveItem,
} from '@ismou-workspace/pass-contracts/client';
import type { DecryptedItem, DecryptedVault } from '@ismou-workspace/pass-contracts/vault';
import { useItemTitle } from '@ismou-workspace/pass-ui';
import {
  Button,
  ColorDot,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  type EntityMenuAction,
  ErrorAlert,
  Stack,
} from '@ismou-workspace/ui';
import {
  ArrowCounterClockwiseIcon,
  CopyIcon,
  FolderSimpleIcon,
  PencilSimpleIcon,
  StarIcon,
  TrashIcon,
  XCircleIcon,
} from '@phosphor-icons/react';
import { type ReactNode, useState } from 'react';
import { useNavigate } from 'react-router';
import { useMessages } from '../../translations';
import { useItemLocation } from './use-item-location';

export interface ItemActions {
  actions: EntityMenuAction[];
  /** The dialogs the actions open: render them beside what shows the menu. */
  dialogs: ReactNode;
  error: Error | null;
}

/** What can be done to an item, from its menu, its row or its panel. */
export function useItemActions(
  item: DecryptedItem,
  vaults: readonly DecryptedVault[],
  vaultId: string | undefined,
): ItemActions {
  const t = useMessages();
  const a = t.items.actions;
  const title = useItemTitle()(item.content);
  const navigate = useNavigate();
  const location = useItemLocation();
  const save = useSaveItem();
  const change = useChangeItem();
  const remove = useDeleteItems();
  const remember = useRememberGenerated();
  const [deleting, setDeleting] = useState(false);
  const busy = save.isPending || change.isPending;

  const open = () => navigate(location.hrefWith({ item: item.id, edit: '1', create: undefined }));
  const closeIfOpen = () => {
    if (location.openItemId === item.id)
      navigate(location.hrefWith({ item: undefined, edit: undefined }));
  };

  const actions: EntityMenuAction[] = [];
  if (item.trashedAt === null) {
    actions.push({ id: 'edit', label: a.edit, icon: <PencilSimpleIcon />, onSelect: open });
    if (item.content.type === 'login' && item.content.password) {
      const password = item.content.password;
      actions.push({
        id: 'copy-password',
        label: a.copyPassword,
        icon: <CopyIcon />,
        onSelect: () =>
          void navigator.clipboard.writeText(password).then(() => {
            remember(password, '');
            save.mutate({
              item,
              vaultId: item.vaultId,
              content: { ...item.content, lastUsedAt: new Date().toISOString() },
            });
          }),
      });
    }
    actions.push({
      id: 'favorite',
      label: item.content.favorite ? a.unfavorite : a.favorite,
      icon: <StarIcon />,
      disabled: busy,
      onSelect: () =>
        save.mutate({
          item,
          vaultId: item.vaultId,
          content: { ...item.content, favorite: !item.content.favorite },
        }),
    });
    const others = vaults.filter((vault) => vault.id !== vaultId);
    if (others.length > 0) {
      actions.push({
        id: 'move',
        label: a.moveTo,
        icon: <FolderSimpleIcon />,
        disabled: busy,
        choices: others.map((vault) => ({
          id: vault.id,
          label: vault.content.name,
          icon: <ColorDot color={vault.content.color} />,
          onSelect: () => change.mutate({ item, change: { vaultId: vault.id } }),
        })),
      });
    }
    actions.push({
      id: 'trash',
      label: a.trash,
      icon: <TrashIcon />,
      destructive: true,
      disabled: busy,
      onSelect: () =>
        change.mutate({ item, change: { trashed: true } }, { onSuccess: closeIfOpen }),
    });
  } else {
    actions.push({
      id: 'restore',
      label: a.restore,
      icon: <ArrowCounterClockwiseIcon />,
      disabled: busy,
      onSelect: () =>
        change.mutate(
          {
            item,
            // An item whose vault was deleted comes back into the first one.
            change: { trashed: false, vaultId: vaultId === item.vaultId ? undefined : vaultId },
          },
          { onSuccess: closeIfOpen },
        ),
    });
    actions.push({
      id: 'delete',
      label: a.deleteForever,
      icon: <XCircleIcon />,
      destructive: true,
      onSelect: () => setDeleting(true),
    });
  }

  const dialogs = (
    <Dialog open={deleting} onOpenChange={setDeleting}>
      <DialogContent className="sm:max-w-md">
        <Stack gap="lg">
          <DialogHeader>
            <DialogTitle>{t.items.deleteTitle}</DialogTitle>
            <DialogDescription>{t.items.deleteDescription(title)}</DialogDescription>
          </DialogHeader>
          <ErrorAlert title={t.items.failed} error={remove.error} />
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">{t.common.cancel}</Button>
            </DialogClose>
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={() =>
                remove.mutate([item.id], {
                  onSuccess: () => {
                    setDeleting(false);
                    closeIfOpen();
                  },
                })
              }
            >
              {a.deleteForever}
            </Button>
          </DialogFooter>
        </Stack>
      </DialogContent>
    </Dialog>
  );

  return { actions, dialogs, error: save.error ?? change.error };
}
