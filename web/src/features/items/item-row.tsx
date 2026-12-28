import { type DecryptedItem, itemSubtitle } from '@ismou-workspace/pass-contracts/vault';
import { useItemMedia, useItemTitle, usePassUiMessages } from '@ismou-workspace/pass-ui';
import { IconButton, type MenuItem, Row, type RowPick, TRASH_DAYS } from '@ismou-workspace/ui';
import { CopyIcon } from '@phosphor-icons/react';
import { useMessages } from '../../translations';
import type { useItemCopy } from './use-item-copy';

export function daysLeft(trashedAt: string): number {
  const passed = Math.floor((Date.now() - new Date(trashedAt).getTime()) / 86_400_000);
  return Math.max(0, TRASH_DAYS - passed);
}

/** What a row copies without opening: a password, a card's number, an identity's email. */
function quickCopy(item: DecryptedItem) {
  const { content } = item;
  if (content.type === 'login' && content.password) {
    return { value: content.password, kind: 'password' as const };
  }
  if (content.type === 'card' && content.number) {
    return { value: content.number, kind: 'other' as const };
  }
  if (content.type === 'identity' && content.email) {
    return { value: content.email, kind: 'username' as const };
  }
  return undefined;
}

export function ItemRow({
  item,
  current,
  detail,
  selection,
  menu,
  copy,
  onOpen,
}: {
  item: DecryptedItem;
  current: boolean;
  /** In place of the subtitle. */
  detail?: string | undefined;
  selection?: RowPick;
  menu?: MenuItem[];
  copy: ReturnType<typeof useItemCopy>;
  onOpen: () => void;
}) {
  const t = useMessages();
  const ui = usePassUiMessages();
  const title = useItemTitle()(item.content);
  const media = useItemMedia(item.content);
  const quick = item.trashedAt ? undefined : quickCopy(item);
  const said = item.trashedAt
    ? t.list.deletedIn(daysLeft(item.trashedAt))
    : (detail ?? itemSubtitle(item.content));
  const names = {
    login: t.list.copyPassword,
    card: t.list.copyNumber,
    identity: t.list.copyEmail,
    note: t.list.copyPassword,
  };
  return (
    <Row
      id={item.id}
      media={media}
      title={title}
      {...(said && { detail: said })}
      current={current}
      onOpen={onOpen}
      {...(selection && { selection })}
      {...(menu && { menu })}
      {...(menu && { drag: { id: item.id, label: title } })}
      {...(quick && {
        actions: (
          <IconButton
            icon={CopyIcon}
            label={names[item.content.type](title)}
            onClick={() =>
              void copy(
                item,
                quick.value,
                quick.kind,
                item.content.type === 'card' ? ui.items.fields.number : ui.items.fields.email,
              )
            }
          />
        ),
      })}
    />
  );
}
