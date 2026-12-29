import { usePlatformShortcuts } from '@ismou-workspace/app-react';
import { useSettings } from '@ismou-workspace/pass-contracts/client';
import {
  compareItems,
  type DecryptedItem,
  ITEM_TYPES,
  matchesSearch,
} from '@ismou-workspace/pass-contracts/vault';
import { usePassUiMessages } from '@ismou-workspace/pass-ui';
import {
  type Action,
  Button,
  DragArea,
  DropBar,
  Empty,
  FilterTags,
  GroupTitle,
  List,
  Notice,
  SearchFacets,
  SelectionBar,
  Skeleton,
  Split,
  useDelayed,
  useHeld,
  useRowSelection,
} from '@ismou-workspace/ui';
import { ArrowCounterClockwiseIcon, StarIcon, TrashIcon, VaultIcon } from '@phosphor-icons/react';
import { type ReactNode, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useMessages } from '../../translations';
import { useHealth } from '../health/use-health';
import { RecoveryKeyDialog } from '../settings/security-dialogs';
import { usePassDialogs } from '../shell/pass-dialogs';
import { PassPage, type PassPageHead, type Place } from '../shell/pass-page';
import { ItemReader } from './item-reader';
import { ItemRow } from './item-row';
import { useIsPhone } from './use-is-phone';
import { useItemLocation } from './use-item-location';
import { useItemMenu } from './use-item-menu';
import { useVaultItems } from './use-vault-items';

export type ItemsViewKind =
  | { kind: 'all' }
  | { kind: 'trash' }
  | { kind: 'vault'; vaultId: string };

function useOnline(): boolean {
  return useSyncExternalStore(
    (change) => {
      window.addEventListener('online', change);
      window.addEventListener('offline', change);
      return () => {
        window.removeEventListener('online', change);
        window.removeEventListener('offline', change);
      };
    },
    () => navigator.onLine,
  );
}

const rows = () => [...document.querySelectorAll<HTMLElement>('[data-row]')];
const focusedRow = () => document.activeElement?.closest<HTMLElement>('[data-row]')?.dataset.row;

/** A list of items beside the one that is open: all of them, a vault's, the trash's. */
export function ItemsView({
  view,
  place,
  head,
  pageHead,
}: {
  view: ItemsViewKind;
  place: Place;
  /** Full width above the list, when there is one: the trash's words and its button. */
  head?: ReactNode;
  /** The page's head in place of the words: a vault's name, the trash. */
  pageHead?: PassPageHead;
}) {
  const t = useMessages();
  const ui = usePassUiMessages();
  const data = useVaultItems();
  const recovered = Boolean(useSettings().data?.content.recoveryKeyUsedAt);
  const [replacing, setReplacing] = useState(false);
  const dialogs = usePassDialogs();
  const location = useItemLocation();
  const menu = useItemMenu(data.vaults);
  const health = useHealth(data.items);
  const phone = useIsPhone();
  const online = useOnline();
  const slow = useDelayed();
  const trash = view.kind === 'trash';
  const { search, type } = location;

  // What the view holds, before the search and the type.
  const held = data.items.filter((item) => {
    if (trash) return item.trashedAt !== null;
    if (item.trashedAt !== null) return false;
    return view.kind !== 'vault' || data.vaultIdOf(item) === view.vaultId;
  });
  const found = held.filter((item) => matchesSearch(item.content, search));
  const listed = found.filter((item) => !type || item.content.type === type).sort(compareItems);
  const grouped = view.kind === 'all' && !search;
  const favourites = grouped ? listed.filter((item) => item.content.favorite) : [];
  const others = listed.filter((item) => !favourites.includes(item));
  const ordered = [...favourites, ...others];
  const ids = useMemo(() => ordered.map((item) => item.id), [ordered]);
  const selection = useRowSelection(ids);
  const chosen = ordered.filter((item) => selection.selected.has(item.id));

  // What is no longer listed is no longer chosen.
  const { selected, select } = selection;
  useEffect(() => {
    const kept = [...selected].filter((id) => ids.includes(id));
    if (kept.length !== selected.size) select(kept);
  }, [ids, selected, select]);

  const asked = location.itemId
    ? data.items.find((item) => item.id === location.itemId)
    : undefined;
  // A desk opens the first one by itself; a phone shows the list first.
  const open = location.itemId ? asked : phone ? undefined : ordered[0];
  const gone = location.itemId !== undefined && !asked && !data.pending;
  const openItem = (id: string | undefined) => location.change({ item: id });

  /** The chosen rows, else the one the keyboard is on, else the open one. */
  const acted = (): DecryptedItem[] => {
    if (chosen.length > 0) return chosen;
    const id = focusedRow() ?? open?.id;
    return ordered.filter((item) => item.id === id);
  };
  const step = (by: number) => {
    const all = rows();
    const at = all.findIndex((row) => row.dataset.row === (focusedRow() ?? open?.id));
    const next = all[at < 0 ? 0 : Math.min(all.length - 1, Math.max(0, at + by))];
    next?.querySelector<HTMLElement>('button, a')?.focus();
    if (next?.dataset.row) openItem(next.dataset.row);
  };

  usePlatformShortcuts(
    [
      { keys: 'J', label: t.common.next, run: () => step(1) },
      { keys: 'K', label: t.common.previous, run: () => step(-1) },
      { keys: 'X', label: t.list.select },
      {
        keys: 'E',
        label: t.actions.edit,
        when: !trash,
        run: () => {
          const [one] = acted();
          if (one) dialogs.editItem(one);
        },
      },
      {
        keys: 'S',
        label: t.actions.favouriteShort,
        when: !trash,
        run: () => {
          const all = acted();
          if (all.length > 0) {
            void menu.actions.favourite(all, !all.every((item) => item.content.favorite));
          }
        },
      },
      {
        keys: 'Delete',
        label: trash ? t.actions.deleteForever : t.actions.trash,
        run: () => {
          const all = acted();
          if (all.length === 0) return;
          selection.clear();
          if (trash) menu.askErase(all);
          else void menu.actions.trash(all);
        },
      },
      {
        keys: 'Ctrl C',
        label: t.actions.copyPassword,
        // A text selected is copied as usual.
        when: !window.getSelection()?.toString(),
        run: () => {
          const [one] = acted();
          if (one?.content.type === 'login' && one.content.password) {
            void menu.copy(one, one.content.password, 'password', ui.items.fields.password);
          }
        },
      },
      { keys: 'Escape', label: t.common.close, run: () => openItem(undefined) },
    ],
    { group: t.frame.group },
  );

  const bulk: Action[] = trash
    ? [
        {
          id: 'restore',
          label: t.actions.restore,
          icon: ArrowCounterClockwiseIcon,
          onAct: () => {
            selection.clear();
            return menu.actions.restore(chosen);
          },
        },
        {
          id: 'erase',
          label: t.actions.deleteForever,
          icon: TrashIcon,
          danger: true,
          onAct: () => menu.askErase(chosen),
        },
      ]
    : [
        {
          id: 'favourite',
          label: t.actions.favouriteShort,
          icon: StarIcon,
          onAct: () => {
            selection.clear();
            return menu.actions.favourite(chosen, !chosen.every((item) => item.content.favorite));
          },
        },
        ...(data.vaults.length > 1
          ? [
              {
                id: 'move',
                label: t.actions.moveTo,
                icon: VaultIcon,
                onAct: () => {},
                items: data.vaults.map((vault) => ({
                  id: vault.id,
                  label: vault.content.name,
                  onSelect: () => {
                    selection.clear();
                    void menu.actions.move(chosen, vault.id);
                  },
                })),
              },
            ]
          : []),
        {
          id: 'trash',
          label: t.actions.trash,
          icon: TrashIcon,
          danger: true,
          onAct: () => {
            selection.clear();
            return menu.actions.trash(chosen);
          },
        },
      ];

  const list = (items: DecryptedItem[]) => (
    <List>
      {items.map((item) => (
        <ItemRow
          key={item.id}
          item={item}
          current={item.id === open?.id}
          selection={selection.rowPick(item.id)}
          menu={menu.menuOf(item)}
          copy={menu.copy}
          onOpen={() => openItem(item.id)}
        />
      ))}
    </List>
  );

  function emptyWords(): { title: string; text: string; action?: ReactNode } {
    if (search) {
      return {
        title: t.list.noResults(search),
        text: t.list.noResultsText,
        action: (
          <Button variant="white" onClick={() => location.change({ q: undefined })}>
            {t.list.clearSearch}
          </Button>
        ),
      };
    }
    if (trash) return { title: t.list.emptyTrash, text: t.list.emptyTrashText };
    if (type) return { title: t.list.noType[type], text: t.list.noTypeText };
    if (view.kind === 'vault') {
      return { title: t.list.emptyVault, text: t.list.emptyVaultText };
    }
    return {
      title: t.list.emptyTitle,
      text: t.list.emptyText,
      action: (
        <Button variant="ink" onClick={() => dialogs.importFile()}>
          {t.frame.import}
        </Button>
      ),
    };
  }

  function content(): ReactNode {
    if (data.error) {
      return (
        <Empty
          title={t.list.failedTitle}
          action={
            <Button variant="white" onClick={data.refetch}>
              {t.common.retry}
            </Button>
          }
        >
          {t.list.failedText}
        </Empty>
      );
    }
    if (data.pending) {
      return slow ? (
        <div role="status" aria-busy="true" className="grid gap-2">
          {[1, 2, 3, 4, 5].map((row) => (
            <Skeleton key={row} className="h-14 w-full rounded-inner" />
          ))}
        </div>
      ) : null;
    }
    const nothing = ordered.length === 0 && !gone;
    const empty = nothing ? emptyWords() : undefined;
    const notices = (
      <>
        {!online && <Notice tone="warning">{t.list.offline}</Notice>}
        {recovered && (
          <Notice
            tone="warning"
            title={t.list.recoveryUsed}
            action={{ label: t.list.newKey, onAct: () => setReplacing(true) }}
          >
            {t.list.recoveryUsedText}
          </Notice>
        )}
        {data.unreadable > 0 && (
          <Notice tone="warning" title={t.list.unreadable(data.unreadable)}>
            {t.list.unreadableText}
          </Notice>
        )}
      </>
    );
    // Nothing found: no filters to narrow it, unless a type is chosen to be cleared.
    const facets =
      nothing && !type ? null : search ? (
        <SearchFacets
          query={search}
          onClear={() => location.change({ q: undefined, type: undefined })}
          selected={type ?? 'all'}
          onSelect={(id) => location.change({ type: id === 'all' ? undefined : id })}
          families={[
            { id: 'all', label: t.frame.everything, count: found.length },
            ...ITEM_TYPES.map((one) => ({
              id: one,
              label: ui.items.plural[one],
              count: found.filter((item) => item.content.type === one).length,
            })),
          ]}
        />
      ) : (
        type && (
          <FilterTags
            tags={[
              {
                id: type,
                label: ui.items.plural[type],
                onRemove: () => location.change({ type: undefined }),
              },
            ]}
          />
        )
      );
    // Nothing found: the words fill the page, as the page of a thing does, not the list's column.
    if (empty) {
      return (
        <div className="grid grid-cols-1 gap-3">
          {notices}
          {facets}
          <Empty title={empty.title} action={empty.action}>
            {empty.text}
          </Empty>
        </div>
      );
    }
    const listPane = (
      <div className="grid grid-cols-1 gap-3">
        {notices}
        {facets}
        {favourites.length > 0 ? (
          <div>
            <GroupTitle>{t.list.favourites}</GroupTitle>
            {list(favourites)}
            {others.length > 0 && (
              <>
                <GroupTitle>{t.list.others}</GroupTitle>
                {list(others)}
              </>
            )}
          </div>
        ) : (
          list(others)
        )}
      </div>
    );
    return (
      <>
        {head}
        <Split
          list={listPane}
          onBack={() => openItem(undefined)}
          reading={
            gone ? (
              <Empty title={t.list.goneTitle}>{t.list.goneText}</Empty>
            ) : (
              open && (
                <ItemReader
                  item={open}
                  vaults={data.vaults}
                  vaultName={
                    data.vaults.find((vault) => vault.id === data.vaultIdOf(open))?.content.name
                  }
                  health={health}
                  menu={menu}
                />
              )
            )
          }
        />
      </>
    );
  }

  return (
    <DragArea
      onDrop={(dragged, vaultId) => {
        const all = selection.selected.has(dragged.id)
          ? chosen
          : ordered.filter((item) => item.id === dragged.id);
        selection.clear();
        void menu.actions.move(all, vaultId);
      }}
    >
      <Held vaults={data.vaults}>
        {(drop) => (
          <PassPage
            place={place}
            {...(pageHead && { head: pageHead })}
            {...(trash ? { shown: 'trash' } : type && { shown: type })}
            instead={
              drop ??
              (chosen.length > 0 ? (
                <SelectionBar count={chosen.length} actions={bulk} onDone={selection.clear} />
              ) : undefined)
            }
          >
            {content()}
            {menu.dialog}
            {replacing && <RecoveryKeyDialog onClose={() => setReplacing(false)} />}
          </PassPage>
        )}
      </Held>
    </DragArea>
  );
}

/** While a row is held, the bar is the vaults. */
function Held({
  vaults,
  children,
}: {
  vaults: ReturnType<typeof useVaultItems>['vaults'];
  children: (drop: ReactNode) => ReactNode;
}) {
  const held = useHeld();
  return children(
    held && vaults.length > 1 ? (
      <DropBar
        places={vaults.map((vault) => ({
          id: vault.id,
          label: vault.content.name,
          icon: VaultIcon,
        }))}
      />
    ) : undefined,
  );
}
