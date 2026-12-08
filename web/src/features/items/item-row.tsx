import type { DecryptedItem, DecryptedVault } from '@ismou-workspace/pass-contracts/vault';
import { itemSubtitle } from '@ismou-workspace/pass-contracts/vault';
import { ItemMark, useItemTitle } from '@ismou-workspace/pass-ui';
import {
  EntityMenu,
  EntityMenuButton,
  Identity,
  RowAction,
  RowListItem,
  RowTarget,
} from '@ismou-workspace/ui';
import { StarIcon } from '@phosphor-icons/react';
import { Link } from 'react-router';
import { useMessages } from '../../translations';
import { useItemActions } from './use-item-actions';
import { useItemLocation } from './use-item-location';

export interface ItemRowProps {
  item: DecryptedItem;
  vaults: readonly DecryptedVault[];
  vaultId: string | undefined;
}

/** One item of a list: opens it beside the list; its menu on right-click and its dots. */
export function ItemRow({ item, vaults, vaultId }: ItemRowProps) {
  const t = useMessages();
  const location = useItemLocation();
  const title = useItemTitle()(item.content);
  const menu = useItemActions(item, vaults, vaultId);

  return (
    <>
      <EntityMenu label={t.items.actionsFor(title)} actions={menu.actions}>
        <RowListItem selected={location.openItemId === item.id}>
          <RowTarget asChild>
            <Link to={location.hrefWith({ item: item.id, edit: undefined, create: undefined })}>
              <Identity
                media={<ItemMark content={item.content} />}
                title={title}
                icon={item.content.favorite ? <StarIcon weight="fill" /> : undefined}
                description={itemSubtitle(item.content)}
              />
            </Link>
          </RowTarget>
          <RowAction>
            <EntityMenuButton />
          </RowAction>
        </RowListItem>
      </EntityMenu>
      {menu.dialogs}
    </>
  );
}
