import { useEmptyTrash } from '@ismou-workspace/pass-contracts/client';
import type { DecryptedItem, DecryptedVault } from '@ismou-workspace/pass-contracts/vault';
import { FavoriteBadges, ItemTypeIcon, usePassUiMessages } from '@ismou-workspace/pass-ui';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  ErrorAlert,
  InlineNote,
  PageHeader,
  RowList,
  RowListSkeleton,
  SearchBox,
  Stack,
} from '@ismou-workspace/ui';
import {
  MagnifyingGlassIcon,
  StarIcon,
  TrashIcon,
  VaultIcon,
  WarningIcon,
} from '@phosphor-icons/react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useMessages } from '../../translations';
import { ItemRow } from './item-row';
import { useItemLocation } from './use-item-location';

export interface ItemListPanelProps {
  shown: readonly DecryptedItem[];
  vaults: readonly DecryptedVault[];
  vaultIdOf: (item: DecryptedItem) => string | undefined;
  pending: boolean;
  error: Error | null;
  unreadable: number;
}

function EmptyTrashDialog({
  count,
  open,
  onOpenChange,
}: {
  count: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useMessages();
  const empty = useEmptyTrash();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <Stack gap="lg">
          <DialogHeader>
            <DialogTitle>{t.items.emptyTrashTitle}</DialogTitle>
            <DialogDescription>{t.items.emptyTrashDescription(count)}</DialogDescription>
          </DialogHeader>
          <ErrorAlert title={t.items.failed} error={empty.error} />
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">{t.common.cancel}</Button>
            </DialogClose>
            <Button
              variant="danger"
              loading={empty.isPending}
              onClick={() => empty.mutate(undefined, { onSuccess: () => onOpenChange(false) })}
            >
              {t.items.emptyTrash}
            </Button>
          </DialogFooter>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}

/** The items a page lists: its title, a search over them, their rows. */
export function ItemListPanel({
  shown,
  vaults,
  vaultIdOf,
  pending,
  error,
  unreadable,
}: ItemListPanelProps) {
  const t = useMessages();
  const ui = usePassUiMessages();
  const navigate = useNavigate();
  const location = useItemLocation();
  const { view, search } = location;
  const [emptying, setEmptying] = useState(false);

  const vault =
    view.kind === 'vault' ? vaults.find((candidate) => candidate.id === view.vaultId) : undefined;
  const title =
    view.kind === 'favorites'
      ? t.views.favorites
      : view.kind === 'trash'
        ? t.views.trash
        : view.kind === 'type'
          ? ui.items.plural[view.type]
          : view.kind === 'vault'
            ? (vault?.content.name ?? t.views.vaults)
            : t.views.all;

  const empty = search
    ? {
        icon: <MagnifyingGlassIcon />,
        title: t.items.empty.search,
        description: t.items.empty.searchDescription,
      }
    : view.kind === 'favorites'
      ? {
          icon: <StarIcon />,
          title: t.items.empty.favorites,
          description: t.items.empty.favoritesDescription,
        }
      : view.kind === 'trash'
        ? {
            icon: <TrashIcon />,
            title: t.items.empty.trash,
            description: t.items.empty.trashDescription,
          }
        : view.kind === 'type'
          ? { icon: <ItemTypeIcon type={view.type} />, title: t.items.empty.type }
          : view.kind === 'vault'
            ? { icon: <VaultIcon />, title: t.items.empty.vault }
            : {
                icon: <VaultIcon />,
                title: t.items.empty.all,
                description: t.items.empty.allDescription,
              };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="max-w-6xl shrink-0 px-(--frame-gutter) pt-8 pb-6">
        <Stack>
          <PageHeader
            title={title}
            description={pending ? undefined : t.items.count(shown.length)}
            actions={
              view.kind === 'trash' && shown.length > 0 ? (
                <Button variant="outline" onClick={() => setEmptying(true)}>
                  {t.items.emptyTrash}
                </Button>
              ) : undefined
            }
          />
          {view.kind === 'all' && !search ? (
            <FavoriteBadges
              items={shown.filter((item) => item.content.favorite)}
              onPick={(item) =>
                navigate(location.hrefWith({ item: item.id, edit: undefined, create: undefined }))
              }
            />
          ) : (
            <SearchBox
              value={search}
              onValueChange={(value) =>
                navigate(location.hrefWith({ search: value }), { replace: true })
              }
              placeholder={t.items.searchPlaceholder}
            />
          )}
        </Stack>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pb-(--frame-clearance)">
        <Stack gap="md" className="max-w-6xl px-(--frame-gutter) pb-10">
          {unreadable > 0 && (
            <InlineNote icon={<WarningIcon />}>{t.items.unreadable(unreadable)}</InlineNote>
          )}
          {error ? (
            <ErrorAlert title={t.items.loadFailed} error={error} />
          ) : pending ? (
            <RowListSkeleton label={t.common.loading} media="square" />
          ) : shown.length === 0 ? (
            <EmptyState variant="plain" {...empty} />
          ) : (
            <RowList>
              {shown.map((item) => (
                <ItemRow key={item.id} item={item} vaults={vaults} vaultId={vaultIdOf(item)} />
              ))}
            </RowList>
          )}
        </Stack>
      </div>
      <EmptyTrashDialog count={shown.length} open={emptying} onOpenChange={setEmptying} />
    </div>
  );
}
