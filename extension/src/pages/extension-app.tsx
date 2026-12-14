import { createQueryClient, setAppTransport } from '@ismou-workspace/app-client';
import {
  type PinStore,
  type VaultKeyStore,
  VaultSessionProvider,
} from '@ismou-workspace/pass-contracts/client';
import { decodeBase64Url, encodeBase64Url } from '@ismou-workspace/pass-contracts/vault';
import { isLocale } from '@ismou-workspace/translations';
import { LocaleProvider } from '@ismou-workspace/translations/react';
import { TooltipProvider } from '@ismou-workspace/ui';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect } from 'react';
import { browser } from 'wxt/browser';
import { z } from 'zod';
import { ask } from '../shared/messaging';
import type { FrameMessage } from '../shared/protocol';
import { local, session } from '../shared/storage';
import { extensionTransport } from '../shared/transport';

/*
 * What every page of the extension stands on (the popup, the in-page frames): Pass reached with
 * the background's native session, the account's language, the vault key from the session
 * storage the background shares.
 */

// Extension pages forbid `eval`: zod checks without compiling.
z.config({ jitless: true });

setAppTransport(
  extensionTransport({
    current: () => ask('session', {}),
    renew: (token) => ask('renew-session', { token }),
  }),
);

const queryClient = createQueryClient();

/** The vault key in the session storage: every page and the background see the same. */
export const sessionKeyStore: VaultKeyStore = {
  load: async () => {
    const raw = await session.get('vaultKey');
    return raw ? decodeBase64Url(raw) : undefined;
  },
  save: async (raw) => {
    await session.set('vaultKey', encodeBase64Url(raw));
    await session.set('lastActivity', Date.now());
  },
  clear: async () => {
    await ask('lock', {});
  },
  subscribe: (listener) => {
    const onChanged = (changes: Record<string, unknown>, area: string) => {
      if (area === 'session' && 'vaultKey' in changes) listener();
    };
    browser.storage.onChanged.addListener(onChanged);
    return () => browser.storage.onChanged.removeListener(onChanged);
  },
};

/** This browser's PIN. */
export const extensionPinStore: PinStore = {
  load: () => local.get('pin'),
  save: (pin) => local.set('pin', pin),
  clear: () => local.remove('pin'),
};

export const STATUS_QUERY_KEY = ['extension-status'] as const;

/** Whether an account is signed in, and which. */
export function useStatus() {
  return useQuery({ queryKey: STATUS_QUERY_KEY, queryFn: () => ask('status', {}) });
}

function Localized({ children }: { children: ReactNode }) {
  const status = useStatus();
  const wanted = status.data?.locale ?? navigator.language.slice(0, 2);
  return <LocaleProvider locale={isLocale(wanted) ? wanted : 'en'}>{children}</LocaleProvider>;
}

export function ExtensionApp({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <Localized>
        <VaultSessionProvider store={sessionKeyStore}>
          <TooltipProvider>{children}</TooltipProvider>
        </VaultSessionProvider>
      </Localized>
    </QueryClientProvider>
  );
}

/** How often an open frame reminds the background it waits on it. */
const PING_MS = 20_000;

/**
 * The background sleeps after half a minute without events (Manifest V3), forgetting the menu or
 * the notification an open frame answers: the frame keeps it awake while it is shown.
 */
export function useKeepBackgroundAwake(): void {
  useEffect(() => {
    const timer = setInterval(() => void ask('ping', {}).catch(() => {}), PING_MS);
    return () => clearInterval(timer);
  }, []);
}

/**
 * The master password is never typed in a frame of a page: the page around could lay its own
 * field over it and read what is typed. The popup (or a window of the extension) takes it; the
 * frame follows.
 */
export async function openUnlock(): Promise<void> {
  try {
    await browser.action.openPopup();
  } catch {
    await browser.windows.create({
      url: browser.runtime.getURL('/popup.html'),
      type: 'popup',
      // The popup's size (720×540), and the window's frame.
      width: 736,
      height: 600,
    });
  }
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** A frame in a page tells its content script how tall it is, and when it closes. */
export function tellParent(message: DistributiveOmit<FrameMessage, 'source'>): void {
  window.parent.postMessage({ source: 'ismou-pass-frame', ...message }, '*');
}
