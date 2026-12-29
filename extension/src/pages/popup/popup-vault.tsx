import { useVaultSession } from '@ismou-workspace/pass-contracts/client';
import {
  type DecryptedItem,
  emptyItemContent,
  generate,
  ITEM_TYPES,
  type ItemType,
  siteOf,
  siteTitle,
} from '@ismou-workspace/pass-contracts/vault';
import { type CopiedKind, ITEM_TYPE_ICONS, usePassUiMessages } from '@ismou-workspace/pass-ui';
import {
  Bar,
  BrowserPopup,
  IconButton,
  Menu,
  Notice,
  PageState,
  type Toast,
  Toasts,
  Words,
} from '@ismou-workspace/ui';
import {
  ArrowLeftIcon,
  ArrowSquareOutIcon,
  DiceFiveIcon,
  DotsThreeIcon,
  LockSimpleIcon,
  SlidersHorizontalIcon,
} from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { ask } from '../../shared/messaging';
import { type Draft, session } from '../../shared/storage';
import { useMessages } from '../../translations';
import { AllView } from './popup-all';
import { FormView } from './popup-form';
import { GeneratorView } from './popup-generator';
import { ItemView } from './popup-item';
import { SettingsView } from './popup-settings';
import { SiteView } from './popup-site';
import {
  refreshBackground,
  useActiveTab,
  useLanguage,
  usePopupVault,
  useRemember,
} from './use-popup-vault';

type Place = 'site' | 'all';

type Screen =
  | { kind: 'list'; place?: Place }
  | { kind: 'item'; itemId: string }
  | { kind: 'form'; draft: Draft }
  | { kind: 'generator' }
  | { kind: 'settings' };

/** The vault, unlocked: the site one is on, or everything; one screen at a time. */
export function PopupVault({
  email,
  name,
  passUrl,
}: {
  email: string;
  name: string;
  passUrl: string;
}) {
  const t = useMessages();
  const ui = usePassUiMessages();
  const { lock } = useVaultSession();
  const vault = usePopupVault();
  const tab = useActiveTab();
  const language = useLanguage();
  const url = tab.data?.url ?? '';
  const site = siteOf(url);
  const remember = useRemember(site?.hostname ?? '');
  const [screen, setScreen] = useState<Screen>({ kind: 'list' });
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<Toast>();
  const toasts = useRef(0);

  useEffect(() => {
    void ask('activity', {}).catch(() => {});
    refreshBackground();
    // What was being typed when the window closed comes back.
    void session.get('draft').then((draft) => {
      if (draft) setScreen({ kind: 'form', draft });
    });
  }, []);

  const say = (text: string, onUndo?: () => void) => {
    const id = String(++toasts.current);
    setToast({
      id,
      text,
      ...(onUndo && {
        onUndo: () => {
          onUndo();
          setToast(undefined);
        },
      }),
    });
  };
  const fill = (item: DecryptedItem) => {
    void ask('fill-item', { tabId: tab.data?.id ?? -1, itemId: item.id })
      .then(({ filled, codeCopied }) =>
        say(filled ? (codeCopied ? t.popup.filledAndCode : t.popup.filled) : t.popup.noForm),
      )
      .catch(() => say(t.popup.failed));
  };
  /** The background writes the clipboard: it clears it, this window closed or not. */
  const copy = async (item: DecryptedItem | undefined, value: string, kind: CopiedKind) => {
    const isAddress = item?.content.type === 'login' && item.content.urls.includes(value);
    const secret = kind !== 'username' && !isAddress;
    await ask('copy', { text: value, secret });
    say(kind === 'password' ? t.popup.passwordCopied : t.popup.copied);
    if (item) void ask('mark-used', { itemId: item.id }).catch(() => {});
  };
  const create = (type: ItemType) => {
    const vaultId = vault.vaults[0]?.id;
    if (!vaultId) return;
    const content =
      type === 'login'
        ? {
            ...emptyItemContent('login'),
            password: generate(vault.settings.generator, language),
            ...(site && { title: siteTitle(url), urls: [site.origin] }),
          }
        : emptyItemContent(type);
    setScreen({ kind: 'form', draft: { vaultId, content } });
    void session.set('draft', { vaultId, content });
  };
  const edit = (item: DecryptedItem) => {
    const draft = { itemId: item.id, vaultId: item.vaultId, content: item.content };
    setScreen({ kind: 'form', draft });
  };
  const open = (item: DecryptedItem) => setScreen({ kind: 'item', itemId: item.id });
  const home = () => setScreen({ kind: 'list' });

  const listed = screen.kind === 'list';
  // "This site" first, "All" when the tab is none, or once one searches.
  const place: Place = search ? 'all' : (listed && screen.place) || (site ? 'site' : 'all');
  const opened =
    screen.kind === 'item' ? vault.items.find((item) => item.id === screen.itemId) : undefined;
  const title =
    screen.kind === 'form'
      ? screen.draft.itemId
        ? t.form.editTitle
        : t.form.new[screen.draft.content.type]
      : screen.kind === 'generator'
        ? t.app.generator
        : screen.kind === 'settings'
          ? t.app.settings
          : screen.kind === 'item'
            ? opened
              ? opened.content.title.trim() || ui.items.untitled
              : ''
            : '';

  const more = (
    <Menu
      align="end"
      trigger={<IconButton icon={DotsThreeIcon} weight="bold" label={t.app.more} />}
      items={[
        {
          id: 'generator',
          label: t.app.generator,
          icon: DiceFiveIcon,
          onSelect: () => setScreen({ kind: 'generator' }),
        },
        {
          id: 'settings',
          label: t.app.settings,
          icon: SlidersHorizontalIcon,
          onSelect: () => setScreen({ kind: 'settings' }),
        },
        {
          id: 'open',
          label: t.app.openPass,
          icon: ArrowSquareOutIcon,
          onSelect: () => void browser.tabs.create({ url: passUrl }),
        },
        'line',
        { id: 'lock', label: t.app.lock, icon: LockSimpleIcon, onSelect: () => void lock() },
      ]}
    />
  );
  const head = listed ? (
    <div className="flex items-center gap-2">
      <Words
        places={[
          { id: 'site', label: t.popup.thisSite },
          { id: 'all', label: t.popup.all },
        ]}
        current={place}
        onSelect={(next) => {
          setSearch('');
          setScreen({ kind: 'list', place: next as Place });
        }}
      />
      {more}
    </div>
  ) : (
    <div className="flex items-center gap-2">
      <IconButton
        icon={ArrowLeftIcon}
        weight="bold"
        label={t.app.back}
        variant="white"
        onClick={() => {
          if (screen.kind === 'form') void session.remove('draft');
          home();
        }}
      />
      {title && <h1 className="truncate text-title">{title}</h1>}
    </div>
  );

  function body() {
    if (vault.pending || tab.isPending) return <PageState state="loading" />;
    if (vault.error) return <PageState state="broken" title={t.popup.loadFailed} />;
    switch (screen.kind) {
      case 'settings':
        return <SettingsView email={email} name={name} />;
      case 'generator':
        return (
          <GeneratorView
            saved={vault.settings.generator}
            onCopy={(password) => {
              void ask('copy', { text: password, secret: true }).then(() => {
                remember(password);
                say(t.generator.copied);
              });
            }}
          />
        );
      case 'form':
        return (
          <FormView
            draft={screen.draft}
            vault={vault}
            site={site?.hostname ?? ''}
            onDone={(itemId) => setScreen(itemId ? { kind: 'item', itemId } : { kind: 'list' })}
          />
        );
      case 'item':
        return opened ? (
          <ItemView
            item={opened}
            url={url}
            vault={vault}
            onFill={fill}
            onCopy={copy}
            onEdit={() => edit(opened)}
            onTrashed={(undo) => {
              home();
              say(t.item.trashed(opened.content.title), undo);
            }}
            onUnlinked={(undo) => say(t.item.unlinked, undo)}
          />
        ) : (
          <PageState state="notFound" />
        );
      case 'list':
        return place === 'site' ? (
          <SiteView
            url={url}
            items={vault.items}
            siteIcons={vault.settings.siteIcons}
            onFill={fill}
            onCopyPassword={(item) => {
              if (item.content.type === 'login') {
                void copy(item, item.content.password, 'password');
              }
            }}
            onOpen={open}
            onAddLogin={() => create('login')}
          />
        ) : (
          <AllView
            items={vault.items}
            search={search}
            siteIcons={vault.settings.siteIcons}
            onOpen={open}
          />
        );
    }
  }

  return (
    <BrowserPopup
      className="rounded-none shadow-none"
      words={head}
      bar={
        <div className="grid gap-2">
          <Toasts toast={toast} onDismiss={() => setToast(undefined)} />
          {listed && (
            <Bar
              value={search}
              onValueChange={setSearch}
              onSubmit={() => {}}
              asks={false}
              shortcuts={false}
              placeholder={t.popup.search}
              field={{ autoFocus: true }}
              add={{
                label: t.popup.add,
                items: ITEM_TYPES.map((type) => ({
                  id: type,
                  label: ui.items.types[type],
                  icon: ITEM_TYPE_ICONS[type],
                  onSelect: () => create(type),
                })),
              }}
            />
          )}
        </div>
      }
    >
      {vault.offline && <Notice tone="warning">{t.popup.offline}</Notice>}
      {body()}
    </BrowserPopup>
  );
}
