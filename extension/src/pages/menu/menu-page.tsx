import { useVaultSession } from '@ismou-workspace/pass-contracts/client';
import { Button } from '@ismou-workspace/ui';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useCallback, useEffect } from 'react';
import { ask } from '../../shared/messaging';
import type { MenuPick } from '../../shared/protocol';
import { useMessages } from '../../translations';
import { openUnlock, tellFrame, useKeepBackgroundAwake } from '../extension-app';
import { useFrameHeight } from '../use-frame-height';
import { MenuSuggestions } from './menu-suggestions';
import { MenuUnlock } from './menu-unlock';

/**
 * The keyboard in the frame: the arrows move between the rows (Enter presses one, as any button),
 * Escape closes the menu for this field.
 */
function useMenuKeys(token: string) {
  useEffect(() => {
    const rows = () => [...document.querySelectorAll<HTMLElement>('li button')];
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        tellFrame('menu', token, { type: 'close', dismissed: true });
        return;
      }
      const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
      const all = rows();
      if (!step || all.length === 0) return;
      event.preventDefault();
      const at = all.indexOf(document.activeElement as HTMLElement);
      const next = at < 0 ? 0 : (at + step + all.length) % all.length;
      all[next]?.focus();
    };
    // The page gave the frame the keyboard: the first row takes it (the PIN's boxes, their own).
    const onFocus = () => {
      if (document.activeElement === document.body) rows()[0]?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('focus', onFocus);
    };
  }, [token]);
}

function Message({
  title,
  text,
  children,
}: {
  title: string;
  text?: string;
  children?: ReactNode;
}) {
  return (
    <div className="grid justify-items-start gap-2 p-3">
      <b className="font-medium">{title}</b>
      {text && <p className="text-small">{text}</p>}
      {children}
    </div>
  );
}

/** The suggestions under a page's field: what Pass can fill there, picked with one press. */
export function MenuPage({ token }: { token: string }) {
  const t = useMessages().menu;
  const ref = useFrameHeight('menu', token);
  useKeepBackgroundAwake();
  useMenuKeys(token);
  const { state } = useVaultSession();
  const menu = useQuery({
    queryKey: ['menu', token, state.status],
    queryFn: () => ask('menu-state', { token }),
  });
  const { refetch } = menu;
  const refresh = useCallback(() => void refetch(), [refetch]);
  const close = () => tellFrame('menu', token, { type: 'close' });

  // The background fills, then closes the frame itself.
  const pick = (choice: MenuPick) => void ask('menu-pick', { token, pick: choice }).catch(close);

  async function newLogin() {
    await ask('menu-new-login', { token });
    await openUnlock();
    close();
  }

  const data = menu.data;
  let body: ReactNode = null;
  if (data?.status === 'expired') body = <Message title={t.expired} />;
  else if (data?.status === 'signed-out') {
    body = <Message title={t.signedOut} text={t.signedOutText} />;
  } else if (data?.status === 'no-vault') {
    body = (
      <Message title={t.noVault}>
        <Button href={data.passUrl} target="_blank" rel="noreferrer">
          {t.setUp}
        </Button>
      </Message>
    );
  } else if (data?.status === 'locked') {
    body = <MenuUnlock token={token} pin={data.pin} onUnlocked={refresh} />;
  } else if (data?.status === 'ready') {
    body = (
      <MenuSuggestions
        menu={data}
        onPick={pick}
        onNewLogin={() => void newLogin()}
        onExpired={refresh}
      />
    );
  }

  return (
    <div ref={ref} className="p-2">
      {body}
    </div>
  );
}
