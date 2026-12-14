import type { DecryptedItem } from '@ismou-workspace/pass-contracts/vault';
import { Badge } from '@ismou-workspace/ui';
import { ItemFavicon, useItemTitle } from './item-parts';

export interface FavoriteBadgesProps {
  /** The favorites, in the order to show. */
  items: readonly DecryptedItem[];
  onPick: (item: DecryptedItem) => void;
}

/** The favorite items as badges on one line, scrolling sideways, each picking its item. */
export function FavoriteBadges({ items, onPick }: FavoriteBadgesProps) {
  const titleOf = useItemTitle();
  return (
    <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
      {items.map((item) => (
        <Badge key={item.id} variant="default" asChild className="shrink-0">
          <button type="button" onClick={() => onPick(item)}>
            <ItemFavicon content={item.content} />
            {titleOf(item.content)}
          </button>
        </Badge>
      ))}
    </div>
  );
}
