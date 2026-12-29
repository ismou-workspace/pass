import { useVaultSession } from '@ismou-workspace/pass-contracts/client';
import { Button, Notice } from '@ismou-workspace/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { ask } from '../../shared/messaging';
import type { ActResult, NotificationAction, NotificationState } from '../../shared/protocol';
import { useMessages } from '../../translations';
import { openUnlock, tellFrame, useKeepBackgroundAwake } from '../extension-app';
import { useFrameHeight } from '../use-frame-height';
import { Ask } from './notification-body';
import { NotificationReady } from './notification-ready';

/** An offer to save left alone goes away; a page waiting for a passkey doesn't. */
export const LEFT_ALONE_MS = 30_000;
const TOAST_MS = 4000;

function fades(data: NotificationState | undefined): boolean {
  if (data?.status === 'failed') return data.kind === 'save' || data.kind === 'update';
  return data?.status === 'ready' && (data.kind === 'save' || data.kind === 'update');
}

/** Runs `leave` once the pointer has stayed away long enough. */
function useLeftAlone(active: boolean, leave: () => void) {
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!active || over) return;
    const timer = setTimeout(leave, LEFT_ALONE_MS);
    return () => clearTimeout(timer);
  }, [active, over, leave]);
  return { onPointerEnter: () => setOver(true), onPointerLeave: () => setOver(false) };
}

/** What a page's login or passkey asks, at the top right: answered in one press. */
export function NotificationPage({ token }: { token: string }) {
  const t = useMessages();
  const n = t.notification;
  const ref = useFrameHeight('notification', token);
  useKeepBackgroundAwake();
  const { state } = useVaultSession();
  const notification = useQuery({
    queryKey: ['notification', token, state.status],
    queryFn: () => ask('notification-state', { token }),
  });
  const [toast, setToast] = useState<string>();
  const close = useCallback(() => tellFrame('notification', token, { type: 'close' }), [token]);

  const words = (done: NonNullable<Extract<ActResult, { status: 'done' }>['toast']>) =>
    ({
      saved: n.saved(done.title),
      updated: n.updated,
      passkey: n.passkeySaved(done.title),
      never: n.neverDone,
    })[done.kind];

  const act = useMutation({
    mutationFn: (action: NotificationAction) => ask('notification-act', { token, action }),
    onSuccess: async (result) => {
      if (result.status === 'failed') await notification.refetch();
      else if (result.toast) setToast(words(result.toast));
      else close();
    },
  });
  const { mutate } = act;
  const answer = { act: mutate, busy: act.isPending };
  const dismiss = useCallback(() => mutate({ kind: 'dismiss' }), [mutate]);

  const data = notification.data;
  const pointer = useLeftAlone(!toast && !act.isPending && fades(data), dismiss);

  useEffect(() => {
    if (data?.status === 'done') close();
  }, [data, close]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(close, TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast, close]);

  let body: ReactNode = null;
  if (toast) {
    body = (
      <p role="status" className="font-medium">
        {toast}
      </p>
    );
  } else if (data?.status === 'expired') {
    body = (
      <Ask
        title={n.expiredTitle}
        actions={
          <Button variant="ink" onClick={close}>
            {n.close}
          </Button>
        }
      >
        <p className="text-small text-grey">{n.expiredText}</p>
      </Ask>
    );
  } else if (data?.status === 'locked') {
    const passkey = data.kind === 'passkey-create' || data.kind === 'passkey-get';
    body = (
      <Ask
        title={
          data.kind === 'passkey-create'
            ? n.createTitle(data.host)
            : data.kind === 'passkey-get'
              ? n.getTitle(data.host)
              : n.saveTitle
        }
        actions={
          <>
            <Button variant="ink" onClick={() => void openUnlock()}>
              {t.menu.unlock}
            </Button>
            <Button
              variant={passkey ? 'bare' : 'mist'}
              onClick={() => mutate({ kind: passkey ? 'passkey-elsewhere' : 'dismiss' })}
            >
              {data.kind === 'passkey-create'
                ? n.elsewhere
                : data.kind === 'passkey-get'
                  ? n.another
                  : n.notNow}
            </Button>
          </>
        }
      >
        <p className="text-small text-grey">{passkey ? n.lockedPasskey : n.lockedSave}</p>
      </Ask>
    );
  } else if (data?.status === 'failed') {
    const passkey = data.kind === 'passkey-create' || data.kind === 'passkey-get';
    body = (
      <Ask
        title={passkey ? n.failedPasskey : n.failedLogin}
        actions={
          <>
            <Button variant="ink" busy={act.isPending} onClick={() => mutate({ kind: 'retry' })}>
              {n.retry}
            </Button>
            <Button onClick={dismiss}>{n.dontSave}</Button>
          </>
        }
      >
        <p className="text-small text-grey">{n.noAnswer}</p>
      </Ask>
    );
  } else if (data?.status === 'ready') {
    body = <NotificationReady data={data} {...answer} />;
  }

  return (
    <div ref={ref} {...pointer} className="grid gap-3 p-7">
      {body}
      {act.error && <Notice tone="warning">{n.noAnswer}</Notice>}
    </div>
  );
}
