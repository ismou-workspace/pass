import { useRememberGenerated } from '@ismou-workspace/pass-contracts/client';
import {
  type DecryptedItem,
  type DecryptedVault,
  generate,
  type Health,
} from '@ismou-workspace/pass-contracts/vault';
import { ItemDetails, ItemHeading } from '@ismou-workspace/pass-ui';
import { IconButton, IconButtonGroup, Menu, Surface } from '@ismou-workspace/ui';
import { DotsThreeIcon, PencilSimpleIcon, StarIcon } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import { useMessages } from '../../translations';
import { useGeneratorOptions } from '../generator/use-generator-options';
import { usePassDialogs } from '../shell/pass-dialogs';
import { ItemAlert } from './item-alert';
import { useMarkUsed } from './use-item-copy';
import type { useItemMenu } from './use-item-menu';

/** The item that is open. */
export function ItemReader({
  item,
  vaults,
  vaultName,
  health,
  menu,
}: {
  item: DecryptedItem;
  vaults: readonly DecryptedVault[];
  vaultName: string | undefined;
  health: Health | undefined;
  menu: ReturnType<typeof useItemMenu>;
}) {
  const t = useMessages();
  const dialogs = usePassDialogs();
  const generator = useGeneratorOptions();
  const remember = useRememberGenerated();
  const markUsed = useMarkUsed();
  const [revealed, setRevealed] = useState<string>();
  const latest = useRef({ item, markUsed });
  latest.current = { item, markUsed };

  // Opened: used.
  useEffect(() => {
    if (item.id) latest.current.markUsed(latest.current.item);
  }, [item.id]);

  const live = item.trashedAt === null;

  function changePassword() {
    const password = generate(generator.options, generator.language);
    if (item.content.type !== 'login') return;
    remember(password);
    setRevealed(item.id);
    void menu.actions.change(
      [{ item, change: { content: { ...item.content, password } } }],
      (_, before) => ({ content: before.content }),
      () => t.toasts.newPassword,
    );
  }

  return (
    <Surface elevation="rest" className="grid grid-cols-1 gap-4">
      <ItemHeading content={item.content}>
        <IconButtonGroup label={t.actions.more}>
          {live && (
            <>
              <IconButton
                icon={StarIcon}
                label={t.actions.favouriteShort}
                aria-pressed={item.content.favorite}
                weight={item.content.favorite ? 'fill' : 'regular'}
                onClick={() => void menu.actions.favourite([item], !item.content.favorite)}
              />
              <IconButton
                icon={PencilSimpleIcon}
                label={t.actions.edit}
                onClick={() => dialogs.editItem(item)}
              />
            </>
          )}
          <Menu
            align="end"
            items={menu.menuOf(item)}
            trigger={<IconButton icon={DotsThreeIcon} weight="bold" label={t.actions.more} />}
          />
        </IconButtonGroup>
      </ItemHeading>
      <ItemDetails
        item={item}
        vaultName={live && vaults.length > 1 ? vaultName : undefined}
        revealPassword={revealed === item.id}
        notice={
          <ItemAlert
            item={item}
            health={health}
            onRestore={() => void menu.actions.restore([item])}
            onChangePassword={changePassword}
          />
        }
        onCopy={(value, kind, label) => menu.copy(item, value, kind, label)}
        onEdit={live ? () => dialogs.editItem(item) : undefined}
        onUnlinkApp={live ? (url) => void menu.actions.unlinkApp(item, url) : undefined}
      />
    </Surface>
  );
}
