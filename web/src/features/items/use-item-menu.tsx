import type { DecryptedItem, DecryptedVault } from '@ismou-workspace/pass-contracts/vault';
import { usePassUiMessages } from '@ismou-workspace/pass-ui';
import { Button, Dialog, type MenuItem } from '@ismou-workspace/ui';
import {
  ArrowCounterClockwiseIcon,
  CopyIcon,
  CopySimpleIcon,
  PencilSimpleIcon,
  StarIcon,
  TrashIcon,
  UserIcon,
  VaultIcon,
} from '@phosphor-icons/react';
import { useState } from 'react';
import { useMessages } from '../../translations';
import { usePassDialogs } from '../shell/pass-dialogs';
import { useItemActions } from './use-item-actions';
import { useItemCopy } from './use-item-copy';

/**
 * What can be done to an item, from its row and from where it is read, and the question asked
 * before deleting for good (draw `dialog` once).
 */
export function useItemMenu(vaults: readonly DecryptedVault[]) {
  const t = useMessages();
  const ui = usePassUiMessages();
  const a = t.actions;
  const dialogs = usePassDialogs();
  const actions = useItemActions(vaults);
  const copy = useItemCopy();
  const [erasing, setErasing] = useState<readonly DecryptedItem[]>();

  function menuOf(item: DecryptedItem): MenuItem[] {
    if (item.trashedAt) {
      return [
        {
          id: 'restore',
          label: a.restore,
          icon: ArrowCounterClockwiseIcon,
          onSelect: () => void actions.restore([item]),
        },
        'line',
        {
          id: 'erase',
          label: a.deleteForever,
          icon: TrashIcon,
          danger: true,
          onSelect: () => setErasing([item]),
        },
      ];
    }
    const { content } = item;
    const menu: MenuItem[] = [];
    if (content.type === 'login' && content.password) {
      menu.push({
        id: 'password',
        label: a.copyPassword,
        icon: CopyIcon,
        shortcut: 'Ctrl C',
        onSelect: () => void copy(item, content.password, 'password', ui.items.fields.password),
      });
    }
    if (content.type === 'login' && (content.username || content.email)) {
      menu.push({
        id: 'username',
        label: a.copyUsername,
        icon: UserIcon,
        onSelect: () =>
          void copy(item, content.username || content.email, 'username', ui.items.fields.username),
      });
    }
    menu.push(
      {
        id: 'edit',
        label: a.edit,
        icon: PencilSimpleIcon,
        shortcut: 'E',
        onSelect: () => dialogs.editItem(item),
      },
      {
        id: 'favourite',
        label: content.favorite ? a.unfavourite : a.favourite,
        icon: StarIcon,
        shortcut: 'S',
        onSelect: () => void actions.favourite([item], !content.favorite),
      },
      {
        id: 'duplicate',
        label: a.duplicate,
        icon: CopySimpleIcon,
        onSelect: () => void actions.duplicate(item),
      },
    );
    if (vaults.length > 1) {
      menu.push({
        id: 'move',
        label: a.moveTo,
        icon: VaultIcon,
        items: vaults.map((vault) => ({
          id: vault.id,
          label: vault.content.name,
          media: { icon: VaultIcon, tint: vault.content.color },
          checked: vault.id === item.vaultId,
          onSelect: () => void actions.move([item], vault.id),
        })),
      });
    }
    menu.push('line', {
      id: 'trash',
      label: a.trash,
      icon: TrashIcon,
      shortcut: 'Del',
      danger: true,
      onSelect: () => void actions.trash([item]),
    });
    return menu;
  }

  const [only] = erasing ?? [];
  const dialog = erasing && only && (
    <Dialog
      open
      onClose={() => setErasing(undefined)}
      title={
        erasing.length === 1
          ? t.confirm.deleteOne(only.content.title || ui.items.untitled)
          : t.confirm.deleteMany(erasing.length)
      }
      actions={
        <>
          <Button onClick={() => setErasing(undefined)}>{t.common.cancel}</Button>
          <Button
            variant="danger"
            onClick={() => {
              setErasing(undefined);
              void actions.erase(erasing);
            }}
          >
            {a.delete}
          </Button>
        </>
      }
    >
      <p>{t.confirm.text}</p>
    </Dialog>
  );

  return { menuOf, askErase: setErasing, actions, copy, dialog };
}
