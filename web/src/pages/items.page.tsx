import { ITEM_TYPES, type ItemType } from '@ismou-workspace/pass-contracts/vault';
import { useEffect } from 'react';
import { ItemsView } from '../features/items/items-view';
import { useItemLocation } from '../features/items/use-item-location';
import { usePassDialogs } from '../features/shell/pass-dialogs';

export function ItemsPage() {
  const { create, change } = useItemLocation();
  const { newItem } = usePassDialogs();

  // `?new=login` opens the form and leaves the address.
  useEffect(() => {
    if (!(ITEM_TYPES as readonly string[]).includes(create ?? '')) return;
    newItem(create as ItemType);
    change({ new: undefined }, true);
  }, [create, newItem, change]);

  return <ItemsView view={{ kind: 'all' }} place="all" />;
}
