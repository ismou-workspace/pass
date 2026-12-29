import { createQueryClient, setAppTransport } from '@ismou-workspace/app-client';
import {
  DEFAULT_SETTINGS,
  emptyItemContent,
  encodeBase64Url,
  encryptItemContent,
  encryptSettings,
  encryptVaultContent,
  importVaultKey,
  KDF_DEFAULT,
  newRecordId,
  randomBytes,
} from '@ismou-workspace/pass-contracts/vault';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { vi } from 'vitest';
import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { ExtensionApp } from '../../src/pages/extension-app';
import type { RequestType, Status } from '../../src/shared/protocol';
import { local, session } from '../../src/shared/storage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
  this.open = true;
};
HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
  this.open = false;
};

export const NOW = '2026-01-01T00:00:00.000Z';

export const SIGNED_IN: Status = {
  signedIn: true,
  email: 'ada@ismou.test',
  name: 'Ada',
  passUrl: 'https://pass.ismou.test',
  locale: 'en',
};

type Answers = Partial<Record<RequestType, (request: never) => unknown>>;

/** The background's answers, and what it was asked. */
export function background(answers: Answers) {
  const asked: { type: string }[] = [];
  vi.spyOn(browser.runtime, 'sendMessage').mockImplementation((async (message: {
    type: RequestType;
  }) => {
    asked.push(message);
    const answer = answers[message.type] as ((request: unknown) => unknown) | undefined;
    try {
      return { ok: true, value: answer ? await answer(message) : null };
    } catch (error) {
      return { ok: false, error: (error as Error).message };
    }
  }) as never);
  return asked;
}

/** A vault on the device and on the server, its key in the session when `unlocked`. */
export async function vault({
  unlocked = true,
  set = true,
  url = 'https://example.com/in',
  card = false,
}: {
  unlocked?: boolean;
  set?: boolean;
  url?: string;
  /** A card too: more than one kind of item. */
  card?: boolean;
} = {}) {
  const raw = randomBytes(32);
  const key = await importVaultKey(raw);
  const vaultId = newRecordId();
  const loginId = newRecordId();
  const items = [
    {
      id: loginId,
      vaultId,
      revision: 1,
      trashedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
      content: await encryptItemContent(key, loginId, {
        ...emptyItemContent('login'),
        title: 'Town Hall',
        username: 'ada',
        password: 'pw',
        urls: ['https://example.com'],
      }),
    },
  ];
  if (card) {
    const cardId = newRecordId();
    items.push({
      id: cardId,
      vaultId,
      revision: 1,
      trashedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
      content: await encryptItemContent(key, cardId, {
        ...emptyItemContent('card'),
        title: 'Debit card',
      }),
    });
  }
  const vaults = [
    {
      id: vaultId,
      revision: 1,
      createdAt: NOW,
      updatedAt: NOW,
      content: await encryptVaultContent(key, vaultId, { name: 'Home', color: 'lilac' }),
    },
  ];
  const settings = { revision: 0, content: await encryptSettings(key, DEFAULT_SETTINGS) };
  await local.set('items', items);
  await local.set('vaults', vaults);
  await local.set('settings', settings);
  if (unlocked) await session.set('vaultKey', encodeBase64Url(raw));
  vi.spyOn(browser.tabs, 'query').mockResolvedValue([{ id: 7, url }] as never);
  const server = { down: false };
  setAppTransport({
    url: (path) => path,
    upload: async () => ({}) as never,
    fetch: async (path) => {
      if (server.down) throw new TypeError('Failed to fetch');
      if (path.endsWith('/vault-key')) {
        return set
          ? Response.json({
              kdf: KDF_DEFAULT,
              salt: 'a'.repeat(22),
              byPassword: `v1.${'a'.repeat(16)}.${'a'.repeat(64)}`,
              byRecovery: `v1.${'a'.repeat(16)}.${'a'.repeat(64)}`,
              revision: 1,
              createdAt: NOW,
              updatedAt: NOW,
            })
          : new Response(null, { status: 404 });
      }
      if (path.endsWith('/items')) return Response.json(items);
      if (path.endsWith('/vaults')) return Response.json(vaults);
      if (path.endsWith('/settings')) return Response.json(settings);
      return new Response(null, { status: 404 });
    },
  });
  return { server, loginId, vaultId };
}

let mounted: { root: Root; host: HTMLElement } | undefined;

export async function show(children: ReactNode) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const client = createQueryClient();
  client.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  await act(async () => root.render(<ExtensionApp client={client}>{children}</ExtensionApp>));
  mounted = { root, host };
  return host;
}

export async function close() {
  if (mounted) {
    const { root, host } = mounted;
    await act(async () => root.unmount());
    host.remove();
    mounted = undefined;
  }
}

export function reset() {
  fakeBrowser.reset();
  vi.restoreAllMocks();
  Object.defineProperty(browser, 'permissions', {
    value: { contains: async () => true, request: async () => true },
    configurable: true,
  });
}

const text = () => document.body.textContent ?? '';

/** Waits until the page says it. */
export async function see(words: string) {
  await vi.waitFor(
    async () => {
      await act(async () => {});
      if (!text().includes(words)) throw new Error(`Not on screen: ${words}\n${text()}`);
    },
    { timeout: 3000 },
  );
}

export function named(name: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>('button, a, [role=menuitem]')].find(
    (element) => (element.getAttribute('aria-label') ?? element.textContent)?.trim() === name,
  );
  if (!found) throw new Error(`No button named ${name}.`);
  return found;
}

export async function press(name: string) {
  const element = named(name);
  await act(async () => {
    // A menu's button opens as the pointer goes down.
    if (element.hasAttribute('aria-haspopup')) {
      element.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    }
    element.click();
  });
}

export function field(label: string): HTMLInputElement {
  const found = [...document.querySelectorAll('label')].find(
    (element) => element.textContent?.trim() === label,
  );
  const input = found && document.getElementById(found.htmlFor);
  if (!(input instanceof HTMLInputElement)) throw new Error(`No field ${label}.`);
  return input;
}

/** The field, once it is drawn. */
export async function fieldShown(label: string) {
  return vi.waitFor(async () => {
    await act(async () => {});
    return field(label);
  });
}

export async function write(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
