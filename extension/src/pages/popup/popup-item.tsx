import { useChangeItem, useSaveItem, vaultOf } from '@ismou-workspace/pass-contracts/client';
import { type DecryptedItem, loginsForSite } from '@ismou-workspace/pass-contracts/vault';
import { type CopiedKind, ItemDetails, ItemHeading } from '@ismou-workspace/pass-ui';
import { Button, IconButton, Menu, Notice } from '@ismou-workspace/ui';
import {
  DotsThreeIcon,
  PencilSimpleIcon,
  SignInIcon,
  StarIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { useMessages } from '../../translations';
import { type PopupVaultData, refreshBackground } from './use-popup-vault';

/** One item: everything it holds, filled, copied, changed or put in the trash. */
export function ItemView({
  item,
  url,
  vault,
  onFill,
  onCopy,
  onEdit,
  onTrashed,
  onUnlinked,
}: {
  item: DecryptedItem;
  url: string;
  vault: PopupVaultData;
  onFill: (item: DecryptedItem) => void;
  onCopy: (item: DecryptedItem, value: string, kind: CopiedKind) => Promise<unknown>;
  onEdit: () => void;
  onTrashed: (undo: () => void) => void;
  onUnlinked: (undo: () => void) => void;
}) {
  const t = useMessages();
  const save = useSaveItem();
  const change = useChangeItem();
  const { content } = item;
  const vaultId = vaultOf(item, vault.vaults) ?? item.vaultId;
  const fillable =
    content.type === 'card' ||
    content.type === 'identity' ||
    (content.type === 'login' && loginsForSite([item], url).length > 0);

  const rewrite = (next: DecryptedItem['content'], from = item) =>
    save.mutateAsync({ item: from, vaultId: from.vaultId, content: next }).then((saved) => {
      refreshBackground();
      return saved;
    });
  const trash = () =>
    change.mutate(
      { item, change: { trashed: true } },
      {
        onSuccess: (trashed) => {
          refreshBackground();
          onTrashed(() =>
            change.mutate(
              { item: trashed, change: { trashed: false } },
              { onSuccess: refreshBackground },
            ),
          );
        },
      },
    );
  const unlink = (address: string) => {
    if (content.type !== 'login') return;
    const urls = content.urls.filter((each) => each !== address);
    void rewrite({ ...content, urls }).then((saved) =>
      onUnlinked(() => void rewrite(content, saved)),
    );
  };

  return (
    <div className="grid gap-4 px-2">
      <ItemHeading content={content}>
        <IconButton
          icon={StarIcon}
          label={content.favorite ? t.item.removeFavorite : t.item.addFavorite}
          aria-pressed={content.favorite}
          onClick={() => void rewrite({ ...content, favorite: !content.favorite })}
        />
        <IconButton icon={PencilSimpleIcon} label={t.item.edit} onClick={onEdit} />
        <Menu
          align="end"
          trigger={<IconButton icon={DotsThreeIcon} weight="bold" label={t.app.more} />}
          items={[{ id: 'trash', label: t.item.trash, icon: TrashIcon, onSelect: trash }]}
        />
      </ItemHeading>
      {fillable && (
        <Button variant="ink" icon={SignInIcon} onClick={() => onFill(item)}>
          {t.popup.fill}
        </Button>
      )}
      {(save.error ?? change.error) && <Notice tone="warning" title={t.popup.failed} />}
      <ItemDetails
        item={item}
        vaultName={
          vault.vaults.length > 1
            ? vault.vaults.find((each) => each.id === vaultId)?.content.name
            : undefined
        }
        onCopy={(value, kind) => onCopy(item, value, kind)}
        onEdit={onEdit}
        onUnlinkApp={unlink}
      />
    </div>
  );
}
