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
  DropdownMenuTrigger,
  ErrorAlert,
  IconButton,
  Identity,
  Inline,
  RowAction,
  RowList,
  RowListItem,
  RowListSkeleton,
  RowTarget,
  SearchBox,
  SectionLabel,
  Stack,
  Text,
} from '@ismou-workspace/ui';
import {
  ArrowLeftIcon,
  ArrowSquareOutIcon,
  GearSixIcon,
  LockSimpleIcon,
  MagicWandIcon,
  PencilSimpleIcon,
  PlusIcon,
  SignInIcon,
} from '@phosphor-icons/react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { ask } from '../../shared/messaging';
import { useMessages } from '../../translations';
import { PopupSettings } from './popup-settings';

type Screen =
  | { kind: 'list' }
  | { kind: 'item'; itemId: string }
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

/** The head of a screen below the list: back, its title, its actions. */
function ScreenHeader({
  title,
  onBack,
  actions,
}: {
  title: ReactNode;
  onBack: () => void;
  actions?: ReactNode;
}) {
  const t = useMessages();
  return (
    <Inline gap="sm" justify="between">
      <Inline gap="xs">
        <IconButton
          variant="ghost"
          size="icon-sm"
          label={t.app.back}
          icon={<ArrowLeftIcon />}
          onClick={onBack}
        />
        <Text strong>{title}</Text>
      </Inline>
      {actions && <Inline gap="xs">{actions}</Inline>}
    </Inline>
  );
}

function ItemRow({
  item,
  tabId,
  fillable,
  onOpen,
}: {
  item: DecryptedItem;
  tabId: number | undefined;
  fillable: boolean;
  onOpen: () => void;
}) {
  const t = useMessages();
  const ui = usePassUiMessages();
  const titleOf = useItemTitle();
  const remember = useRememberGenerated();
  const fill = useMutation({
    mutationFn: () => ask('fill-item', { tabId: tabId ?? -1, itemId: item.id }),
    onSuccess: () => window.close(),
  });
  const content = item.content;
  return (
    <RowListItem>
      <RowTarget onClick={onOpen}>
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
            variant="ghost"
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

/** The vault, unlocked: this site's items first, every item searched, one opened, edited. */
export function PopupVault({ email, passUrl }: { email: string; passUrl: string }) {
  const t = useMessages();
  const ui = usePassUiMessages();
  const titleOf = useItemTitle();
  const { lock } = useVaultSession();
  const tab = useActiveTab();
  const items = useItems();
  const vaults = useVaults();
  const save = useSaveItem();
  const remember = useRememberGenerated();
  const [generator, setGenerator] = useGenerator();
  const [screen, setScreen] = useState<Screen>({ kind: 'list' });
  const [search, setSearch] = useState('');

  useEffect(() => {
    void ask('activity', {}).catch(() => {});
    void ask('refresh-vault', {}).catch(() => {});
  }, []);

  const all = (items.data?.items ?? []).filter((item) => item.trashedAt === null);
  const vaultList = vaults.data ?? [];
  const url = tab.data?.url ?? '';
  const forSite = siteOf(url) ? loginsForSite(all, url) : [];
  const toList = () => setScreen({ kind: 'list' });

  if (screen.kind === 'settings') {
    return (
      <Stack gap="sm" className="p-3">
        <ScreenHeader title={t.app.settings} onBack={toList} />
        <PopupSettings email={email} />
      </Stack>
    );
  }
  if (screen.kind === 'generator') {
    return (
      <Stack gap="md" className="p-3">
        <ScreenHeader title={t.app.generator} onBack={toList} />
        <GeneratorPanel
          options={generator}
          onOptionsChange={setGenerator}
          onCopied={(password) => remember(password, siteOf(url)?.hostname ?? '')}
        />
      </Stack>
    );
  }
  if (screen.kind === 'edit') {
    const item = screen.itemId
      ? all.find((candidate) => candidate.id === screen.itemId)
      : undefined;
    const initial = item?.content ?? {
      ...emptyItemContent(screen.type),
      ...(screen.type === 'login' && siteOf(url)
        ? { title: siteTitle(url), urls: [siteOf(url)?.origin ?? ''] }
        : {}),
    };
    const vaultId = (item && vaultOf(item, vaultList)) ?? vaultList[0]?.id ?? '';
    return (
      <Stack gap="md" className="p-3">
        <ScreenHeader
          title={item ? titleOf(item.content) : ui.items.types[screen.type]}
          onBack={() => (item ? setScreen({ kind: 'item', itemId: item.id }) : toList())}
        />
        <ItemForm
          initial={initial}
          vaults={vaultList}
          vaultId={vaultId}
          generatorOptions={generator}
          onGeneratorOptionsChange={setGenerator}
          onGenerated={(password) => remember(password, siteOf(url)?.hostname ?? '')}
          creating={!item}
          pending={save.isPending}
          error={save.error}
          onCancel={() => (item ? setScreen({ kind: 'item', itemId: item.id }) : toList())}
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
  const opened =
    screen.kind === 'item' ? all.find((candidate) => candidate.id === screen.itemId) : undefined;
  if (opened) {
    const item = opened;
    return (
      <Stack gap="md" className="p-3">
        <ScreenHeader
          title={titleOf(item.content)}
          onBack={toList}
          actions={
            <IconButton
              variant="ghost"
              size="icon-sm"
              label={t.popup.edit}
              icon={<PencilSimpleIcon />}
              onClick={() => setScreen({ kind: 'edit', itemId: item.id, type: item.content.type })}
            />
          }
        />
        <ItemDetails item={item} onPasswordCopied={(password) => remember(password)} />
      </Stack>
    );
  }

  const searched = all.filter((item) => matchesSearch(item.content, search));
  const open = (item: DecryptedItem) => setScreen({ kind: 'item', itemId: item.id });

  return (
    <Stack gap="md" className="p-3">
      <Inline gap="xs">
        <SearchBox
          value={search}
          onValueChange={setSearch}
          placeholder={t.popup.searchPlaceholder}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton
              variant="ghost"
              size="icon-sm"
              label={t.popup.newItem}
              icon={<PlusIcon />}
            />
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
        <IconButton
          variant="ghost"
          size="icon-sm"
          label={t.app.generator}
          icon={<MagicWandIcon />}
          onClick={() => setScreen({ kind: 'generator' })}
        />
        <IconButton
          variant="ghost"
          size="icon-sm"
          label={t.app.settings}
          icon={<GearSixIcon />}
          onClick={() => setScreen({ kind: 'settings' })}
        />
        <IconButton
          variant="ghost"
          size="icon-sm"
          label={t.app.openWeb}
          icon={<ArrowSquareOutIcon />}
          onClick={() => void browser.tabs.create({ url: passUrl })}
        />
        <IconButton
          variant="ghost"
          size="icon-sm"
          label={t.app.lock}
          icon={<LockSimpleIcon />}
          onClick={() => void lock()}
        />
      </Inline>
      <ErrorAlert title={t.popup.loadFailed} error={items.error ?? vaults.error} />
      {items.isPending ? (
        <RowListSkeleton label={t.app.name} media="square" />
      ) : search ? (
        searched.length === 0 ? (
          <Text muted>{t.popup.noResults}</Text>
        ) : (
          <RowList>
            {searched.slice(0, 50).map((item) => (
              <ItemRow
                key={item.id}
                item={item}
                tabId={tab.data?.id}
                fillable={
                  forSite.includes(item) ||
                  item.content.type === 'card' ||
                  item.content.type === 'identity'
                }
                onOpen={() => open(item)}
              />
            ))}
          </RowList>
        )
      ) : (
        <Stack gap="md">
          {siteOf(url) && (
            <Stack gap="sm">
              <SectionLabel>
                {t.popup.thisSite} · {siteOf(url)?.hostname}
              </SectionLabel>
              {forSite.length === 0 ? (
                <Stack gap="sm" align="start">
                  <Caption>{t.popup.noneForSite}</Caption>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setScreen({ kind: 'edit', type: 'login' })}
                  >
                    <PlusIcon />
                    {t.app.newLogin}
                  </Button>
                </Stack>
              ) : (
                <RowList>
                  {forSite.map((item) => (
                    <ItemRow
                      key={item.id}
                      item={item}
                      tabId={tab.data?.id}
                      fillable
                      onOpen={() => open(item)}
                    />
                  ))}
                </RowList>
              )}
            </Stack>
          )}
          <Stack gap="sm">
            <SectionLabel>{t.popup.all}</SectionLabel>
            {all.length === 0 ? (
              <Text muted>{t.popup.empty}</Text>
            ) : (
              <RowList>
                {all.slice(0, 200).map((item) => (
                  <ItemRow
                    key={item.id}
                    item={item}
                    tabId={tab.data?.id}
                    fillable={false}
                    onOpen={() => open(item)}
                  />
                ))}
              </RowList>
            )}
          </Stack>
        </Stack>
      )}
    </Stack>
  );
}
