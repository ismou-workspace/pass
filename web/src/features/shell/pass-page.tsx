import { AppAccount, usePlatformShortcuts, useUndoable } from '@ismou-workspace/app-react';
import { useVaultSession } from '@ismou-workspace/pass-contracts/client';
import { ITEM_TYPES } from '@ismou-workspace/pass-contracts/vault';
import { ITEM_TYPE_ICONS, usePassUiMessages } from '@ismou-workspace/pass-ui';
import { AppPage, Display, type MenuItem, PageHead, Words } from '@ismou-workspace/ui';
import { DiceFiveIcon, DownloadSimpleIcon, LockSimpleIcon, VaultIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { useHref, useNavigate } from 'react-router';
import { PASS_WEB_PARAMS, PASS_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';
import { broadcastLock } from '../lock/lock-channel';
import { PassBar } from './pass-bar';
import { usePassDialogs } from './pass-dialogs';

export type Place = 'all' | 'vaults' | 'health' | 'generator';

/** A page of one thing (a vault, the trash): back to its place, its name, its three dots. */
export interface PassPageHead {
  title: ReactNode;
  /** The place it goes back to, above the name. */
  path: string;
  onBack: () => void;
  menu?: MenuItem[];
}

const PLACES: Record<Place, string> = {
  all: PASS_WEB_PATHS.items,
  vaults: PASS_WEB_PATHS.vaults,
  health: PASS_WEB_PATHS.health,
  generator: PASS_WEB_PATHS.generator,
};

/** A page of Pass: its four places, what it displays, its bar. */
export function PassPage({
  place,
  shown,
  instead,
  head,
  children,
}: {
  place: Place;
  /** What is shown of the items: a type, or the trash. */
  shown?: string;
  instead?: ReactNode;
  /** In place of the words: the page of one thing. */
  head?: PassPageHead;
  children: ReactNode;
}) {
  const t = useMessages();
  const ui = usePassUiMessages();
  const navigate = useNavigate();
  const dialogs = usePassDialogs();
  const { lock } = useVaultSession();
  const { done } = useUndoable();
  const hrefs = {
    all: useHref(PLACES.all),
    vaults: useHref(PLACES.vaults),
    health: useHref(PLACES.health),
    generator: useHref(PLACES.generator),
  };

  function lockAll() {
    broadcastLock();
    void lock().then(() => done({ message: t.lock.locked }));
  }

  usePlatformShortcuts(
    [
      { keys: 'L', label: t.frame.lock, run: lockAll },
      // In place of the bar's own: a new login at once.
      { keys: 'C', label: ui.items.types.login, run: () => dialogs.newItem('login') },
    ],
    { group: t.frame.group },
  );

  const show = (id: string, label: string, to: string): MenuItem => ({
    id,
    label,
    checked: (shown ?? 'all') === id,
    onSelect: () => navigate(to),
  });
  const display: MenuItem[] = [
    {
      id: 'show',
      label: t.frame.show,
      items: [
        show('all', t.frame.everything, PASS_WEB_PATHS.items),
        ...ITEM_TYPES.map((type) =>
          show(type, ui.items.plural[type], `/?${PASS_WEB_PARAMS.type}=${type}`),
        ),
        show('trash', t.places.trash, PASS_WEB_PATHS.trash),
      ],
    },
    'line',
    {
      id: 'import',
      label: t.frame.import,
      icon: DownloadSimpleIcon,
      onSelect: () => dialogs.importFile(),
    },
    { id: 'lock', label: t.frame.lock, icon: LockSimpleIcon, shortcut: 'L', onSelect: lockAll },
  ];

  const add: MenuItem[] = [
    ...ITEM_TYPES.map((type) => ({
      id: type,
      label: ui.items.types[type],
      icon: ITEM_TYPE_ICONS[type],
      onSelect: () => dialogs.newItem(type),
    })),
    'line' as const,
    {
      id: 'vault',
      label: t.frame.vault,
      icon: VaultIcon,
      onSelect: () => dialogs.editVault(),
    },
    {
      id: 'generate',
      label: t.frame.generate,
      icon: DiceFiveIcon,
      onSelect: () => navigate(PASS_WEB_PATHS.generator),
    },
  ];

  const tools = <Display items={display} active={shown !== undefined} />;
  const account = <AppAccount />;

  return (
    <AppPage
      tint="lilac"
      {...(head && {
        head: (
          <PageHead
            title={head.title}
            onBack={head.onBack}
            path={[{ label: head.path, onSelect: head.onBack }]}
            {...(head.menu && { menu: head.menu })}
            tools={tools}
            account={account}
          />
        ),
      })}
      words={
        <Words
          places={(Object.keys(PLACES) as Place[]).map((id) => ({
            id,
            label: t.places[id],
            href: hrefs[id],
          }))}
          current={place}
          onSelect={(id) => navigate(PLACES[id as Place])}
        />
      }
      tools={tools}
      account={account}
      bar={<PassBar add={{ label: t.frame.add, items: add }} instead={instead} />}
    >
      {children}
    </AppPage>
  );
}
