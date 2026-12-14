import type { DecryptedItem } from '@ismou-workspace/pass-contracts/vault';
import { Badge, Inline } from '@ismou-workspace/ui';
import { ItemTypeIcon, useItemTitle } from './item-parts';

export interface FavoriteBadgesProps {
  /** The favorites, in the order to show. */
  items: readonly DecryptedItem[];
  onPick: (item: DecryptedItem) => void;
}

/** The favorite items as badges on one line, each a button that picks its item. */
export function FavoriteBadges({ items, onPick }: FavoriteBadgesProps) {
  const titleOf = useItemTitle();
  return (
    <Inline gap="sm" wrap>
      {items.map((item) => (
        <Badge key={item.id} variant="outline" asChild>
          <button type="button" onClick={() => onPick(item)}>
            <ItemTypeIcon type={item.content.type} />
            {titleOf(item.content)}
          </button>
        </Badge>
      ))}
    </Inline>
  );
}
