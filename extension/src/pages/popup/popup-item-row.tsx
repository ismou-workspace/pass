import type { DecryptedItem } from '@ismou-workspace/pass-contracts/vault';
import { useItemMedia, useItemTitle } from '@ismou-workspace/pass-ui';
import { Row } from '@ismou-workspace/ui';
import type { ReactNode } from 'react';

/** An item in a list of the popup: its picture, its title, what tells it apart. */
export function PopupItemRow({
  item,
  detail,
  actions,
  siteIcons,
  onOpen,
}: {
  item: DecryptedItem;
  detail?: ReactNode;
  actions?: ReactNode;
  siteIcons: boolean;
  onOpen: () => void;
}) {
  const media = useItemMedia(item.content, siteIcons);
  const title = useItemTitle()(item.content);
  return (
    <Row
      media={media}
      title={title}
      label={title}
      {...(detail !== undefined && { detail })}
      {...(actions !== undefined && { actions })}
      onOpen={onOpen}
    />
  );
}
