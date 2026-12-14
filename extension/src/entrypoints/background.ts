import { setAppTransport } from '@ismou-workspace/app-client';
import { loginsForSite } from '@ismou-workspace/pass-contracts/vault';
import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { z } from 'zod';
import { passSession, renewPassSession, signIn, signOut, status } from '../background/account';
import { showIconMark } from '../background/action-icon';
import {
  act,
  captured,
  closeMenu,
  type FrameOf,
  fillBest,
  fillItem,
  isMenuOpen,
  menuState,
  notificationState,
  openMenu,
  passkeyCreate,
  passkeyGet,
  pendingNotification,
  pickFromMenu,
  shouldAutoOpen,
  tabGone,
} from '../background/autofill';
import {
  checkAutoLock,
  lock,
  refreshVault,
  touch,
  unlockWithDevicePin,
  vaultData,
} from '../background/vault';
import type { IconMark } from '../shared/icon-mark';
import { answerRequests } from '../shared/messaging';
import type { TabMessage } from '../shared/protocol';
import { preferences } from '../shared/storage';
import { extensionTransport } from '../shared/transport';

type Sender = Parameters<Parameters<typeof browser.runtime.onMessage.addListener>[0]>[1];

/** A request of the extension's own pages (the popup, the in-page frames). */
function fromExtensionPage(sender: Sender): void {
  if (!sender.url?.startsWith(browser.runtime.getURL('/'))) {
    throw new Error('Only the extension’s pages may ask this.');
  }
}

/** A request of a content script: the frame it runs in, as the browser names it. */
function frameOf(sender: Sender): FrameOf {
  const tabId = sender.tab?.id;
  if (tabId === undefined || !sender.url || sender.url.startsWith(browser.runtime.getURL('/'))) {
    throw new Error('Only pages’ content scripts may ask this.');
  }
  return { tabId, frameId: sender.frameId ?? 0, url: sender.url };
}

/** The icon's mark: locked (signed in), else how many logins the page's site has. */
async function iconMark(url: string | undefined): Promise<IconMark> {
  const data = await vaultData().catch(() => undefined);
  if (!data) return (await status()).signedIn ? { kind: 'locked' } : { kind: 'none' };
  const count = url ? loginsForSite(data.items, url).length : 0;
  return count > 0 ? { kind: 'count', count } : { kind: 'none' };
}

async function updateBadge(tabId: number, url: string | undefined): Promise<void> {
  await showIconMark(await iconMark(url), tabId).catch(() => {});
}

/** Every tab: the mark of none in particular (locked or not), then the active tab's own. */
async function updateBadges(): Promise<void> {
  await showIconMark(await iconMark(undefined)).catch(() => {});
  await updateActiveBadge();
}

/** Fields' marks follow the toolbar's: every frame asks its own again. */
async function tellMarksChanged(): Promise<void> {
  const tabs = await browser.tabs.query({});
  const told: TabMessage = { type: 'icon-mark-changed' };
  for (const tab of tabs) {
    if (tab.id !== undefined) void browser.tabs.sendMessage(tab.id, told).catch(() => {});
  }
}

async function updateActiveBadge(): Promise<void> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id !== undefined) await updateBadge(tab.id, tab.url);
}

// Extension pages forbid `eval`: zod checks without compiling.
z.config({ jitless: true });

export default defineBackground(() => {
  setAppTransport(extensionTransport({ current: passSession, renew: renewPassSession }));

  answerRequests({
    status: async () => status(),
    'sign-in': async ({ coreUrl }, sender) => {
      fromExtensionPage(sender);
      return signIn(coreUrl);
    },
    'sign-out': async (_request, sender) => {
      fromExtensionPage(sender);
      await signOut();
      return null;
    },
    session: async (_request, sender) => {
      fromExtensionPage(sender);
      return passSession();
    },
    'renew-session': async ({ token }, sender) => {
      fromExtensionPage(sender);
      return renewPassSession(token);
    },
    lock: async (_request, sender) => {
      fromExtensionPage(sender);
      await lock();
      return null;
    },
    ping: async () => null,
    activity: async () => {
      await touch();
      return null;
    },
    'refresh-vault': async (_request, sender) => {
      fromExtensionPage(sender);
      await refreshVault();
      return null;
    },
    'fill-item': async ({ tabId, itemId }, sender) => {
      fromExtensionPage(sender);
      const data = await vaultData();
      const item = data?.items.find((candidate) => candidate.id === itemId);
      if (!item) return { filled: false };
      await touch();
      const form =
        item.content.type === 'card'
          ? 'card'
          : item.content.type === 'identity'
            ? 'identity'
            : 'sign-in';
      await fillItem(tabId, item, form);
      return { filled: true };
    },
    'menu-open': async ({ field, form }, sender) => openMenu(frameOf(sender), field, form),
    'menu-state': async ({ token }, sender) => {
      fromExtensionPage(sender);
      return menuState(token);
    },
    'menu-unlock': async ({ token, pin }, sender) => {
      fromExtensionPage(sender);
      if (!isMenuOpen(token)) throw new Error('This menu closed.');
      return { result: await unlockWithDevicePin(pin) };
    },
    'icon-mark': async (_request, sender) => iconMark(frameOf(sender).url),
    'menu-pick': async ({ token, pick }, sender) => {
      fromExtensionPage(sender);
      return pickFromMenu(token, pick);
    },
    'menu-close': async ({ token }) => {
      closeMenu(token);
      return null;
    },
    'auto-open': async ({ form }, sender) => shouldAutoOpen(frameOf(sender), form),
    captured: async ({ submission }, sender) => {
      await captured(frameOf(sender), submission);
      return null;
    },
    'pending-notification': async (_request, sender) => pendingNotification(frameOf(sender).tabId),
    'notification-state': async ({ token }, sender) => {
      fromExtensionPage(sender);
      return notificationState(token);
    },
    'notification-act': async ({ token, action }, sender) => {
      fromExtensionPage(sender);
      await act(token, action);
      return null;
    },
    'passkey-create': async ({ passkey }, sender) => passkeyCreate(frameOf(sender), passkey),
    'passkey-get': async ({ passkey }, sender) => passkeyGet(frameOf(sender), passkey),
  });

  // Unlocked in a page (the popup, a frame): the vault is read, the logins counted. Locked,
  // signed in or out: every tab's icon says so.
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && 'account' in changes) {
      void updateBadges().then(tellMarksChanged);
    }
    if (area !== 'session' || !('vaultKey' in changes)) return;
    if (changes.vaultKey?.newValue) {
      void touch();
      void refreshVault()
        .then(updateBadges)
        .then(tellMarksChanged)
        .catch(() => {});
    } else {
      void updateBadges().then(tellMarksChanged);
    }
  });
  void updateBadges();

  browser.alarms.create('auto-lock', { periodInMinutes: 1 });
  browser.alarms.create('refresh', { periodInMinutes: 5 });
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === 'auto-lock') void checkAutoLock();
    if (alarm.name === 'refresh') {
      void vaultData()
        .then((data) => (data ? refreshVault() : undefined))
        .catch(() => {});
    }
  });

  browser.idle.onStateChanged.addListener((state) => {
    if (state !== 'locked') return;
    void preferences().then((chosen) => (chosen.lockOnIdle ? lock() : undefined));
  });

  browser.commands.onCommand.addListener((command) => {
    if (command !== 'autofill') return;
    void browser.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
      if (tab?.id !== undefined && tab.url) void fillBest(tab.id, tab.url);
    });
  });

  browser.tabs.onActivated.addListener(({ tabId }) => {
    void browser.tabs.get(tabId).then((tab) => updateBadge(tabId, tab.url));
  });
  browser.tabs.onUpdated.addListener((tabId, change, tab) => {
    if (change.status === 'loading' && change.url) tabGone(tabId);
    if (change.status === 'complete') void updateBadge(tabId, tab.url);
  });
  browser.tabs.onRemoved.addListener((tabId) => tabGone(tabId));
});
