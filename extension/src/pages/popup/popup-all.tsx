import {
  compareItems,
  type DecryptedItem,
  ITEM_TYPES,
  type ItemType,
  itemSubtitle,
  matchesSearch,
} from '@ismou-workspace/pass-contracts/vault';
import { ITEM_TYPE_ICONS, usePassUiMessages } from '@ismou-workspace/pass-ui';
import { Empty, Filter, GroupTitle, List } from '@ismou-workspace/ui';
import { useState } from 'react';
import { useMessages } from '../../translations';
import { PopupItemRow } from './popup-item-row';

/** Past this many, the search is the way. */
const SHOWN_MAX = 200;

/** Every item: the favourites first, a type to narrow, a search. */
export function AllView({
  items,
  search,
  siteIcons,
  onOpen,
}: {
  items: readonly DecryptedItem[];
  search: string;
  siteIcons: boolean;
  onOpen: (item: DecryptedItem) => void;
}) {
  const t = useMessages().popup;
  const ui = usePassUiMessages();
  const [filter, setFilter] = useState<ItemType | 'all'>('all');
  const types = ITEM_TYPES.filter((type) => items.some((item) => item.content.type === type));
  const type = filter !== 'all' && types.includes(filter) ? filter : 'all';
  const shown = items
    .filter((item) => type === 'all' || item.content.type === type)
    .filter((item) => !search || matchesSearch(item.content, search))
    .sort(compareItems);
  const favorites = shown.filter((item) => item.content.favorite);
  const others = shown.filter((item) => !item.content.favorite);

  const rows = (list: readonly DecryptedItem[]) => (
    <List>
      {list.slice(0, SHOWN_MAX).map((item) => (
        <PopupItemRow
          key={item.id}
          item={item}
          siteIcons={siteIcons}
          detail={itemSubtitle(item.content)}
          onOpen={() => onOpen(item)}
        />
      ))}
    </List>
  );

  return (
    <div className="grid gap-3">
      {/* Nothing found: the search is the way, the types are not. */}
      {types.length > 1 && shown.length > 0 && (
        <Filter<ItemType | 'all'>
          label={t.type}
          className="px-2"
          value={[type]}
          onToggle={setFilter}
          options={[
            { value: 'all', label: t.anyType },
            ...types.map((each) => ({
              value: each,
              label: ui.items.plural[each],
              icon: ITEM_TYPE_ICONS[each],
            })),
          ]}
        />
      )}
      {items.length === 0 ? (
        <Empty title={t.nothing}>{t.nothingText}</Empty>
      ) : shown.length === 0 ? (
        <Empty title={t.noResults(search)}>{t.noResultsText}</Empty>
      ) : (
        <div>
          {favorites.length > 0 && (
            <>
              <GroupTitle className="px-2">{t.favorites}</GroupTitle>
              {rows(favorites)}
              {others.length > 0 && <GroupTitle className="px-2">{t.others}</GroupTitle>}
            </>
          )}
          {rows(others)}
        </div>
      )}
    </div>
  );
}
