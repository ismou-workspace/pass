import {
  type DecryptedItem,
  ITEM_TYPES,
  type ItemType,
  itemSubtitle,
  matchesSearch,
} from '@ismou-workspace/pass-contracts/vault';
import { ItemMark, ItemTypeIcon, useItemTitle, usePassUiMessages } from '@ismou-workspace/pass-ui';
import { SearchPalette, type SearchPaletteGroup } from '@ismou-workspace/ui';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { itemHref, PASS_WEB_PARAMS, PASS_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';
import { useVaultItems } from '../items/use-vault-items';

/** Results per type while every type shows; more once a chip narrows to one. */
const FEW = 5;
const MANY = 50;

/**
 * The search across Pass (⌘K / Ctrl K), on this device: the server can't read what it keeps.
 * With nothing typed, the favorites and what changed lately.
 */
export function PassSearchPalette() {
  const t = useMessages();
  const ui = usePassUiMessages();
  const titleOf = useItemTitle();
  const navigate = useNavigate();
  const { items, pending, error } = useVaultItems();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<string>();
  const live = items.filter((item) => item.trashedAt === null);
  const typed = query.trim();

  const toResult = (item: DecryptedItem) => ({
    id: item.id,
    title: titleOf(item.content),
    media: <ItemMark content={item.content} />,
    details: [itemSubtitle(item.content)].filter(Boolean),
    onSelect: () => navigate(itemHref(item.id)),
  });

  let groups: SearchPaletteGroup[];
  if (!typed) {
    const favorites = live.filter((item) => item.content.favorite).slice(0, FEW);
    const recent = [...live]
      .filter((item) => !item.content.favorite)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, FEW);
    groups = [
      { id: 'favorites', label: t.search.favorites, items: favorites.map(toResult) },
      { id: 'recent', label: t.search.recent, items: recent.map(toResult) },
    ].filter((group) => group.items.length > 0);
  } else {
    const found = live.filter((item) => matchesSearch(item.content, typed));
    groups = ITEM_TYPES.filter((type) => !filter || filter === type).map((type: ItemType) => ({
      id: type,
      label: ui.items.plural[type],
      items: found
        .filter((item) => item.content.type === type)
        .slice(0, filter ? MANY : FEW)
        .map(toResult),
    }));
  }
  const counts = (type: ItemType) =>
    live.filter((item) => item.content.type === type && matchesSearch(item.content, typed)).length;

  return (
    <SearchPalette
      query={query}
      onQueryChange={setQuery}
      placeholder={t.search.placeholder}
      groups={groups}
      filters={
        typed
          ? ITEM_TYPES.map((type) => ({
              id: type,
              label: ui.items.plural[type],
              icon: <ItemTypeIcon type={type} />,
              count: counts(type),
            }))
          : undefined
      }
      filter={filter}
      onFilterChange={setFilter}
      loading={pending}
      failed={error !== null}
      onSeeAll={(value) =>
        navigate(
          `${PASS_WEB_PATHS.items}?${new URLSearchParams({ [PASS_WEB_PARAMS.search]: value.trim() })}`,
        )
      }
    />
  );
}
