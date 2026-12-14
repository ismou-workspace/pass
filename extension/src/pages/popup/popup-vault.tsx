import {
  useChangeSettings,
  useItems,
  useRememberGenerated,
  useSaveItem,
  useSettings,
  useVaultSession,
  useVaults,
  vaultOf,
} from '@ismou-workspace/pass-contracts/client';
import {
  DEFAULT_GENERATOR_OPTIONS,
  type DecryptedItem,
  emptyItemContent,
  type GeneratorOptions,
  ITEM_TYPES,
  type ItemType,
  itemSubtitle,
  loginsForSite,
  matchesSearch,
  siteOf,
  siteTitle,
} from '@ismou-workspace/pass-contracts/vault';
import {
  CopyButton,
  FavoriteBadges,
  GeneratorPanel,
  ItemDetails,
  ItemForm,
  ItemMark,
  ItemTypeIcon,
  useItemTitle,
  usePassUiMessages,
} from '@ismou-workspace/pass-ui';
import {
  Button,
  Caption,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  ErrorAlert,
  IconButton,
  Identity,
  Inline,
  Panel,
  RowAction,
  RowList,
  RowListItem,
  RowListSkeleton,
  RowTarget,
  SearchBox,
  SectionLabel,
  SelectOptions,
  Stack,
  Text,
} from '@ismou-workspace/ui';
import {
  ArrowLeftIcon,
  ArrowSquareOutIcon,
  DotsThreeVerticalIcon,
  GearSixIcon,
  LockSimpleIcon,
  MagicWandIcon,
  PencilSimpleIcon,
  PlusIcon,
  SignInIcon,
  SquaresFourIcon,
} from '@phosphor-icons/react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { ask } from '../../shared/messaging';
import { useMessages } from '../../translations';
import { PopupSettings } from './popup-settings';

/** What the panel on the right shows: an item (the first of the list until one is picked), a form, a tool. */
type Screen =
  | { kind: 'item'; itemId?: string }
  | { kind: 'edit'; itemId?: string; type: ItemType }
  | { kind: 'generator' }
  | { kind: 'settings' };

/** The tab the popup opened over: the site it suggests for, where it fills. */
function useActiveTab() {
  return useQuery({
    queryKey: ['active-tab'],
    queryFn: async () => {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      return { id: tab?.id, url: tab?.url ?? '' };
    },
    staleTime: Number.POSITIVE_INFINITY,
  });
}

function useGenerator(): [GeneratorOptions, (options: GeneratorOptions) => void] {
  const settings = useSettings();
  const change = useChangeSettings();
  const [local, setLocal] = useState<GeneratorOptions>();
  return [
    local ?? settings.data?.content.generator ?? DEFAULT_GENERATOR_OPTIONS,
    (options) => {
      setLocal(options);
      change.mutate((current) => ({ ...current, generator: options }));
    },
  ];
}

/** Filling an item into the tab: the popup closes once it is done. */
function useFill(item: DecryptedItem, tabId: number | undefined) {
  return useMutation({
    mutationFn: () => ask('fill-item', { tabId: tabId ?? -1, itemId: item.id }),
    onSuccess: () => window.close(),
  });
}

/** The head of the panel: back (from a form or a tool), its title, its actions. */
function PanelTop({
  title,
  onBack,
  actions,
}: {
  title: ReactNode;
  onBack?: () => void;
  actions?: ReactNode;
}) {
  const t = useMessages();
  return (
    <Inline gap="sm" justify="between">
      <Inline gap="xs">
        {onBack && <IconButton label={t.app.back} icon={<ArrowLeftIcon />} onClick={onBack} />}
        <Text strong>{title}</Text>
      </Inline>
      {actions && <Inline gap="xs">{actions}</Inline>}
    </Inline>
  );
}

function ItemRow({
  item,
  selected,
  tabId,
  fillable,
  onOpen,
}: {
  item: DecryptedItem;
  selected: boolean;
  tabId: number | undefined;
  fillable: boolean;
  onOpen: () => void;
}) {
  const t = useMessages();
  const ui = usePassUiMessages();
  const titleOf = useItemTitle();
  const remember = useRememberGenerated();
  const fill = useFill(item, tabId);
  const content = item.content;
  return (
    <RowListItem selected={selected}>
      <RowTarget onClick={onOpen} aria-current={selected || undefined}>
        <Identity
          media={<ItemMark content={content} />}
          title={titleOf(content)}
          description={itemSubtitle(content)}
        />
      </RowTarget>
      <RowAction>
        {content.type === 'login' && content.password && (
          <CopyButton
            value={content.password}
            label={ui.items.fields.password}
            onCopied={() => remember(content.password)}
          />
        )}
        {fillable && tabId !== undefined && (
          <IconButton
            size="icon-xs"
            label={t.popup.fill}
            icon={<SignInIcon />}
            onClick={() => fill.mutate()}
          />
        )}
      </RowAction>
    </RowListItem>
  );
}

/** An item open in the panel: its mark and title, filling it, changing it, everything it holds. */
function OpenedItem({
  item,
  tabId,
  fillable,
  vaultName,
  onEdit,
}: {
  item: DecryptedItem;
  tabId: number | undefined;
  fillable: boolean;
  vaultName: string | undefined;
  onEdit: () => void;
}) {
  const t = useMessages();
  const titleOf = useItemTitle();
  const remember = useRememberGenerated();
  const fill = useFill(item, tabId);
  return (
    <Stack gap="lg">
      <Inline gap="sm" justify="between">
        <Identity
          media={<ItemMark content={item.content} />}
          title={titleOf(item.content)}
          description={vaultName}
        />
        <Inline gap="xs">
          {fillable && tabId !== undefined && (
            <Button size="sm" loading={fill.isPending} onClick={() => fill.mutate()}>
              <SignInIcon />
              {t.popup.fill}
            </Button>
          )}
          <IconButton label={t.popup.edit} icon={<PencilSimpleIcon />} onClick={onEdit} />
        </Inline>
      </Inline>
      <ErrorAlert title={t.popup.failed} error={fill.error} />
      <ItemDetails item={item} onPasswordCopied={(password) => remember(password)} />
    </Stack>
  );
}

/**
 * The vault, unlocked, in two panes of a fixed size: the list on the canvas (this site's items
 * first, every item searched), and the item picked in a white panel beside it, where forms and
 * tools open too, the list staying.
 */
export function PopupVault({ email, passUrl }: { email: string; passUrl: string }) {
  const t = useMessages();
  const ui = usePassUiMessages();
  const titleOf = useItemTitle();
  const { lock } = useVaultSession();
  const tab = useActiveTab();
  const items = useItems();
  const vaults = useVaults();
  const save = useSaveItem();
  // The design system's search box takes no autoFocus: the window opens with it focused.
  useEffect(() => {
    document.querySelector<HTMLInputElement>('input[type="search"], input')?.focus();
  }, []);
  const remember = useRememberGenerated();
  const [generator, setGenerator] = useGenerator();
  const [screen, setScreen] = useState<Screen>({ kind: 'item' });
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<ItemType | 'all'>('all');

  useEffect(() => {
    void ask('activity', {}).catch(() => {});
    void ask('refresh-vault', {}).catch(() => {});
  }, []);

  const live = (items.data?.items ?? []).filter((item) => item.trashedAt === null);
  // The filter offers the kinds the vault holds, and only with two or more: nothing to choose
  // otherwise. A kind gone (its last item deleted) shows everything again.
  const types = ITEM_TYPES.filter((type) => live.some((item) => item.content.type === type));
  const type = typeFilter !== 'all' && types.includes(typeFilter) ? typeFilter : undefined;
  const all = type ? live.filter((item) => item.content.type === type) : live;
  const favorites = live.filter((item) => item.content.favorite);
  const vaultList = vaults.data ?? [];
  const tabId = tab.data?.id;
  const url = tab.data?.url ?? '';
  const site = siteOf(url);
  // The site's logins lead the list, unless another kind is shown.
  const forSite = site && (!type || type === 'login') ? loginsForSite(all, url) : [];
  const searched = search ? all.filter((item) => matchesSearch(item.content, search)) : [];
  const fillable = (item: DecryptedItem) =>
    forSite.includes(item) || item.content.type === 'card' || item.content.type === 'identity';
  const vaultName = (item: DecryptedItem) =>
    vaultList.find((vault) => vault.id === vaultOf(item, vaultList))?.content.name;

  // The item the panel shows: the one picked, else the first of the list in view.
  const shown = search ? searched : [...forSite, ...all.filter((item) => !forSite.includes(item))];
  const opened =
    screen.kind === 'item'
      ? (screen.itemId && all.find((item) => item.id === screen.itemId)) || shown[0]
      : undefined;
  const open = (item: DecryptedItem) => setScreen({ kind: 'item', itemId: item.id });
  const row = (item: DecryptedItem, canFill: boolean) => (
    <ItemRow
      key={item.id}
      item={item}
      selected={item.id === opened?.id}
      tabId={tabId}
      fillable={canFill}
      onOpen={() => open(item)}
    />
  );

  function panel(): ReactNode {
    switch (screen.kind) {
      case 'settings':
        return (
          <Stack gap="md">
            <PanelTop title={t.app.settings} onBack={() => setScreen({ kind: 'item' })} />
            <PopupSettings email={email} />
          </Stack>
        );
      case 'generator':
        return (
          <Stack gap="md">
            <PanelTop title={t.app.generator} onBack={() => setScreen({ kind: 'item' })} />
            <GeneratorPanel
              options={generator}
              onOptionsChange={setGenerator}
              onCopied={(password) => remember(password, site?.hostname ?? '')}
            />
          </Stack>
        );
      case 'edit': {
        const item = screen.itemId ? all.find((each) => each.id === screen.itemId) : undefined;
        const initial = item?.content ?? {
          ...emptyItemContent(screen.type),
          ...(screen.type === 'login' && site
            ? { title: siteTitle(url), urls: [site.origin] }
            : {}),
        };
        const back = () => setScreen({ kind: 'item', itemId: item?.id });
        return (
          <Stack gap="md">
            <PanelTop
              title={item ? titleOf(item.content) : ui.items.types[screen.type]}
              onBack={back}
            />
            <ItemForm
              initial={initial}
              vaults={vaultList}
              vaultId={(item && vaultOf(item, vaultList)) ?? vaultList[0]?.id ?? ''}
              generatorOptions={generator}
              onGeneratorOptionsChange={setGenerator}
              onGenerated={(password) => remember(password, site?.hostname ?? '')}
              creating={!item}
              pending={save.isPending}
              error={save.error}
              onCancel={back}
              onSubmit={(content, chosen) =>
                save.mutate(
                  { item, vaultId: chosen, content },
                  { onSuccess: (saved) => setScreen({ kind: 'item', itemId: saved.id }) },
                )
              }
            />
          </Stack>
        );
      }
      case 'item':
        if (opened) {
          return (
            <OpenedItem
              key={opened.id}
              item={opened}
              tabId={tabId}
              fillable={fillable(opened)}
              vaultName={vaultName(opened)}
              onEdit={() =>
                setScreen({ kind: 'edit', itemId: opened.id, type: opened.content.type })
              }
            />
          );
        }
        return items.isPending ? null : (
          <Stack gap="sm" align="start">
            <Text muted>{live.length === 0 ? t.popup.empty : t.popup.noResults}</Text>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setScreen({ kind: 'edit', type: 'login' })}
            >
              <PlusIcon />
              {t.app.newLogin}
            </Button>
          </Stack>
        );
    }
  }

  return (
    // Edge to edge: the browser draws the window's corners, and they round what runs to them.
    <div className="flex h-full flex-col">
      <Panel flush className="flex h-12 shrink-0 items-center gap-1 border-b pr-2">
        <SearchBox
          bare
          className="h-full flex-1"
          value={search}
          onValueChange={setSearch}
          placeholder={t.popup.searchPlaceholder}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton variant="default" label={t.popup.newItem} icon={<PlusIcon />} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {ITEM_TYPES.map((type) => (
              <DropdownMenuItem key={type} onSelect={() => setScreen({ kind: 'edit', type })}>
                <ItemTypeIcon type={type} />
                {ui.items.types[type]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton label={t.app.more} icon={<DotsThreeVerticalIcon />} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setScreen({ kind: 'generator' })}>
              <MagicWandIcon />
              {t.app.generator}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setScreen({ kind: 'settings' })}>
              <GearSixIcon />
              {t.app.settings}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void browser.tabs.create({ url: passUrl })}>
              <ArrowSquareOutIcon />
              {t.app.openWeb}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void lock()}>
              <LockSimpleIcon />
              {t.app.lock}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </Panel>
      <div className="flex min-h-0 flex-1">
        <Stack gap="md" className="w-72 shrink-0 overflow-y-auto p-3">
          <ErrorAlert title={t.popup.loadFailed} error={items.error ?? vaults.error} />
          {(types.length > 1 || favorites.length > 0) && (
            <Inline gap="sm">
              {types.length > 1 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <IconButton
                      label={t.popup.typeFilter}
                      icon={type ? <ItemTypeIcon type={type} /> : <SquaresFourIcon />}
                    />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <SelectOptions
                      value={type ?? 'all'}
                      onValueChange={(next) => {
                        setTypeFilter(next as ItemType | 'all');
                        setScreen({ kind: 'item' });
                      }}
                      options={[
                        { value: 'all', label: t.popup.all, icon: <SquaresFourIcon /> },
                        ...types.map((each) => ({
                          value: each,
                          label: ui.items.plural[each],
                          icon: <ItemTypeIcon type={each} />,
                        })),
                      ]}
                    />
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              <FavoriteBadges items={favorites} onPick={open} />
            </Inline>
          )}
          {items.isPending ? (
            <RowListSkeleton label={t.app.name} media="square" />
          ) : search ? (
            searched.length === 0 ? (
              <Text muted>{t.popup.noResults}</Text>
            ) : (
              <RowList>{searched.slice(0, 100).map((item) => row(item, fillable(item)))}</RowList>
            )
          ) : (
            <Stack gap="md">
              {site && (
                <Stack gap="xs">
                  <SectionLabel>
                    {t.popup.thisSite} · {site.hostname}
                  </SectionLabel>
                  {forSite.length === 0 ? (
                    <Caption>{t.popup.noneForSite}</Caption>
                  ) : (
                    <RowList>{forSite.map((item) => row(item, true))}</RowList>
                  )}
                </Stack>
              )}
              <Stack gap="xs">
                <SectionLabel>{type ? ui.items.plural[type] : t.popup.all}</SectionLabel>
                {all.length === 0 ? (
                  <Caption>{t.popup.empty}</Caption>
                ) : (
                  <RowList>
                    {all
                      .filter((item) => !forSite.includes(item))
                      .slice(0, 300)
                      .map((item) => row(item, fillable(item)))}
                  </RowList>
                )}
              </Stack>
            </Stack>
          )}
        </Stack>
        <Panel flush scroll className="flex-1">
          <div className="p-4">{panel()}</div>
        </Panel>
      </div>
    </div>
  );
}
