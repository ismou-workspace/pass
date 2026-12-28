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
  draftNewLogin,
  type FrameOf,
  fillBest,
  fillFromPopup,
  forgetPending,
  isMenuOpen,
  menuState,
  notificationState,
  openMenu,
  passkeyCreate,
  passkeyGet,
  pendingNotification,
  pickFromMenu,
  relayFrame,
  shouldAutoOpen,
  tabGone,
} from '../background/autofill';
import { CLEAR_ALARM, clearClipboard, copy } from '../background/clipboard';
import {
  checkAutoLock,
  lock,
  markUsed,
  refreshVault,
  touch,
  unlockWithDevicePin,
  vaultData,
} from '../background/vault';
import type { IconMark } from '../shared/icon-mark';
import { answerRequests } from '../shared/messaging';
import { preferences } from '../shared/storage';
import { extensionTransport } from '../shared/transport';

type Sender = Parameters<Parameters<typeof browser.runtime.onMessage.addListener>[0]>[1];

/** A request of the extension's own pages (the popup, the in-page frames). */
function fromExtensionPage(sender: Sender): void {
  if (!sender.url?.startsWith(browser.runtime.getURL('/'))) {
    throw new Error('Only the extension’s pages may ask this.');
  }
}

/**
 * A request of the popup: what a page could bring about through a frame it holds (the menu, the
 * notification) is not asked this way.
 */
function fromPopup(sender: Sender): void {
  if (!sender.url?.startsWith(browser.runtime.getURL('/popup.html'))) {
    throw new Error('Only the popup may ask this.');
  }
}

/** A request of a frame of the extension, in a page: the tab it is in. */
function tabOfFrame(sender: Sender): number {
  fromExtensionPage(sender);
  if (sender.tab?.id === undefined) throw new Error('Only a frame in a page may ask this.');
  return sender.tab.id;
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

async function updateActiveBadge(): Promise<void> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id !== undefined) await updateBadge(tab.id, tab.url);
}

// Extension pages forbid `eval`: zod checks without compiling.
z.config({ jitless: true });

export default defineBackground(() => {
  setAppTransport(extensionTransport({ current: passSession, renew: renewPassSession }));

  answerRequests({
    status: async (_request, sender) => {
      fromExtensionPage(sender);
      return status();
    },
    'sign-in': async ({ coreUrl }, sender) => {
      fromPopup(sender);
      return signIn(coreUrl);
    },
    'sign-out': async (_request, sender) => {
      fromPopup(sender);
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
      fromPopup(sender);
      await lock();
      return null;
    },
    ping: async () => null,
    activity: async (_request, sender) => {
      fromPopup(sender);
      await touch();
      return null;
    },
    'refresh-vault': async (_request, sender) => {
      fromPopup(sender);
      await refreshVault();
      return null;
    },
    'fill-item': async ({ tabId, itemId }, sender) => {
      fromPopup(sender);
      return fillFromPopup(tabId, itemId);
    },
    copy: async ({ text, secret }, sender) => {
      fromPopup(sender);
      await touch();
      await copy(text, secret);
      return null;
    },
    'mark-used': async ({ itemId }, sender) => {
      fromPopup(sender);
      const item = (await vaultData())?.items.find((candidate) => candidate.id === itemId);
      if (item) await markUsed(item);
      return null;
    },
    'menu-open': async ({ field, form }, sender) => openMenu(frameOf(sender), field, form),
    'menu-state': async ({ token }, sender) => menuState(token, tabOfFrame(sender)),
    'menu-unlock': async ({ token, pin }, sender) => {
      if (!isMenuOpen(token, tabOfFrame(sender))) throw new Error('This menu closed.');
      return unlockWithDevicePin(pin);
    },
    'menu-pick': async ({ token, pick }, sender) => {
      await pickFromMenu(token, tabOfFrame(sender), pick);
      return null;
    },
    'menu-new-login': async ({ token }, sender) => {
      await draftNewLogin(token, tabOfFrame(sender));
      return null;
    },
    'menu-close': async ({ token }, sender) => {
      closeMenu(token, frameOf(sender).tabId);
      return null;
    },
    frame: async ({ surface, token, message }, sender) => {
      await relayFrame(tabOfFrame(sender), surface, token, message);
      return null;
    },
    'auto-open': async ({ form }, sender) => shouldAutoOpen(frameOf(sender), form),
    captured: async ({ submission }, sender) => {
      await captured(frameOf(sender), submission);
      return null;
    },
    'pending-notification': async (_request, sender) => pendingNotification(frameOf(sender).tabId),
    'notification-state': async ({ token }, sender) => notificationState(token, tabOfFrame(sender)),
    'notification-act': async ({ token, action }, sender) => act(token, tabOfFrame(sender), action),
    'passkey-create': async ({ passkey }, sender) => passkeyCreate(frameOf(sender), passkey),
    'passkey-get': async ({ passkey }, sender) => passkeyGet(frameOf(sender), passkey),
  });

  // Unlocked in a page (the popup, a frame): the vault is read, the logins counted. Locked,
  // signed in or out: every tab's icon says so.
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && 'account' in changes) {
      if (!changes.account?.newValue) forgetPending();
      void updateBadges();
    }
    if (area !== 'session' || !('vaultKey' in changes)) return;
    if (changes.vaultKey?.newValue) {
      void touch();
      void refreshVault()
        .then(updateBadges)
        .catch(() => {});
    } else {
      void updateBadges();
    }
  });
  void updateBadges();

  browser.alarms.create('auto-lock', { periodInMinutes: 1 });
  browser.alarms.create('refresh', { periodInMinutes: 5 });
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === 'auto-lock') void checkAutoLock();
    if (alarm.name === CLEAR_ALARM) void clearClipboard();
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
