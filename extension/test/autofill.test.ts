import { setAppTransport } from '@ismou-workspace/app-client';
import {
  DEFAULT_SETTINGS,
  decryptItems,
  emptyItemContent,
  encodeBase64Url,
  encryptItemContent,
  encryptSettings,
  encryptVaultContent,
  importVaultKey,
  newRecordId,
  randomBytes,
} from '@ismou-workspace/pass-contracts/vault';
import { untranslated } from '@ismou-workspace/translations';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  act,
  captured,
  classify,
  fillFromPopup,
  fillValuesOf,
  forgetPending,
  menuState,
  notificationState,
  openMenu,
  pendingNotification,
  pickFromMenu,
  shouldAutoOpen,
} from '../src/background/autofill';
import { idTokenClaims, normalizeCoreUrl } from '../src/background/oauth';
import { lock, type VaultData } from '../src/background/vault';
import { mayFill } from '../src/content/fill';
import type { TabMessage } from '../src/shared/protocol';
import { local, preferences, session } from '../src/shared/storage';
import { en } from '../src/translations/en';
import { fr } from '../src/translations/fr';

const NOW = '2026-01-01T00:00:00.000Z';

/** A Pass server in memory: what is written, and whether it answers. */
const server = { down: false, created: [] as { id: string; content: string }[] };

interface Sent {
  tabId: number;
  message: TabMessage;
  frameId: number | undefined;
}
const sent: Sent[] = [];
const copied: string[] = [];
let key: CryptoKey;

async function setUp({ unlocked = true } = {}) {
  const raw = randomBytes(32);
  key = await importVaultKey(raw);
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
        title: 'Example',
        username: 'ada',
        password: 'old',
        totp: 'JBSWY3DPEHPK3PXP',
        urls: ['https://example.com'],
      }),
    },
  ];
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
  await local.set('account', {
    coreUrl: 'https://ismou.test',
    passUrl: 'https://pass.ismou.test',
    accountId: 'a',
    email: 'ada@ismou.test',
    name: 'Ada',
    locale: 'en',
    refreshToken: 'r',
  });
  await local.set('items', items);
  await local.set('vaults', vaults);
  await local.set('settings', settings);
  if (unlocked) await session.set('vaultKey', encodeBase64Url(raw));
  setAppTransport({
    url: (path) => path,
    upload: async () => ({}) as never,
    fetch: async (path, init) => {
      if (server.down) throw new TypeError('Failed to fetch');
      if (init?.method === 'POST' && path.endsWith('/items')) {
        const body = JSON.parse(String(init.body));
        server.created.push(body);
        return Response.json(
          { ...body, revision: 1, trashedAt: null, createdAt: NOW, updatedAt: NOW },
          { status: 201 },
        );
      }
      if (path.endsWith('/items')) return Response.json(items);
      if (path.endsWith('/vaults')) return Response.json(vaults);
      return Response.json(settings);
    },
  });
  return { raw, loginId };
}

beforeEach(async () => {
  fakeBrowser.reset();
  forgetPending();
  await lock();
  server.down = false;
  server.created = [];
  sent.length = 0;
  copied.length = 0;
  vi.spyOn(browser.tabs, 'sendMessage').mockImplementation((async (
    tabId: number,
    message: TabMessage,
    options?: { frameId?: number },
  ) => {
    sent.push({ tabId, message, frameId: options?.frameId });
    return message.type === 'fill' ? { filled: true } : undefined;
  }) as never);
  Object.defineProperty(browser, 'offscreen', { value: undefined, configurable: true });
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async (text: string) => void copied.push(text) },
    configurable: true,
  });
});

const PAGE = { tabId: 1, frameId: 0, url: 'https://example.com/signup' };
const submission = {
  form: 'sign-up' as const,
  username: 'grace',
  email: '',
  password: 'fresh-password',
  previousPassword: '',
};

const tokenShown = () => {
  const shown = sent.find(({ message }) => message.type === 'show-notification')?.message;
  if (shown?.type !== 'show-notification') throw new Error('No notification.');
  return shown.token;
};

describe('a login a page sent', () => {
  it('is kept when the server does not take it, and saved on the second try', async () => {
    await setUp();
    await captured(PAGE, submission);
    const token = tokenShown();
    server.down = true;
    expect(await act(token, 1, { kind: 'save' })).toEqual({ status: 'failed' });
    expect(await notificationState(token, 1)).toEqual({ status: 'failed', kind: 'save' });
    server.down = false;
    expect(await act(token, 1, { kind: 'retry' })).toEqual({
      status: 'done',
      toast: { kind: 'saved', title: 'Example' },
    });
    const [saved] = server.created;
    const { items } = await decryptItems(key, [
      { ...saved, revision: 1, trashedAt: null, createdAt: NOW, updatedAt: NOW } as never,
    ]);
    expect(items[0]?.content).toMatchObject({ username: 'grace', password: 'fresh-password' });
    expect(await notificationState(token, 1)).toEqual({ status: 'expired' });
  });

  it('is shown on the next page only', async () => {
    await setUp();
    await captured(PAGE, submission);
    const token = tokenShown();
    expect(await pendingNotification(1)).toEqual({ token });
    expect(await pendingNotification(1)).toBeNull();
  });

  it('is answered from its own tab only, and forgotten at once when declined', async () => {
    await setUp();
    await captured(PAGE, submission);
    const token = tokenShown();
    expect(await notificationState(token, 2)).toEqual({ status: 'expired' });
    await expect(act(token, 2, { kind: 'save' })).rejects.toThrow();
    await act(token, 1, { kind: 'dismiss' });
    expect(await session.get('saves')).toEqual({});
  });

  it('asks to unlock while locked, naming the host only', async () => {
    await setUp({ unlocked: false });
    await captured(PAGE, submission);
    expect(await notificationState(tokenShown(), 1)).toEqual({
      status: 'locked',
      kind: 'save',
      host: 'example.com',
    });
  });

  it('proposes nothing with offerToSave off', async () => {
    await setUp();
    await local.set('preferences', { ...(await preferences()), offerToSave: false });
    await captured(PAGE, submission);
    expect(sent).toEqual([]);
    expect(await session.get('saves')).toBeUndefined();
  });
});

describe('filling', () => {
  it('a login never goes to its site over plain HTTP, nor to another site', async () => {
    const { loginId } = await setUp();
    expect(mayFill(['https://example.com'], 'http://example.com/in')).toBe(false);
    expect(mayFill(['https://example.com'], 'https://evil.test/')).toBe(false);
    for (const url of ['http://example.com/in', 'https://evil.test/']) {
      const { token } = openMenu({ tabId: 1, frameId: 3, url }, 'password', 'sign-in');
      await pickFromMenu(token, 1, { kind: 'item', itemId: loginId });
    }
    expect(sent.some(({ message }) => message.type === 'fill')).toBe(false);
    expect(copied).toEqual([]);
  });

  it('a pick fills the menu’s own frame, at its origin, and copies the code', async () => {
    const { loginId } = await setUp();
    const { token } = openMenu({ tabId: 1, frameId: 3, url: PAGE.url }, 'password', 'sign-in');
    await expect(pickFromMenu(token, 2, { kind: 'item', itemId: loginId })).rejects.toThrow();
    expect(await menuState(token, 2)).toEqual({ status: 'expired' });
    await pickFromMenu(token, 1, { kind: 'item', itemId: loginId });
    expect(sent.find(({ message }) => message.type === 'fill')).toMatchObject({
      frameId: 3,
      message: { origin: 'https://example.com', sites: ['https://example.com'] },
    });
    expect(copied[0]).toMatch(/^\d{6}$/);
  });

  it('“Fill in” of the popup says whether a field took it', async () => {
    const { loginId } = await setUp();
    expect(await fillFromPopup(1, loginId)).toEqual({ filled: true, codeCopied: true });
    vi.spyOn(browser.tabs, 'sendMessage').mockResolvedValue(undefined as never);
    expect(await fillFromPopup(1, loginId)).toEqual({ filled: false, codeCopied: false });
  });

  it('suggestions open by themselves only when the preference says', async () => {
    await setUp();
    expect(await shouldAutoOpen(PAGE, 'sign-in')).toBe(true);
    expect(await shouldAutoOpen(PAGE, 'card')).toBe(false);
    await local.set('preferences', { ...(await preferences()), showSuggestions: false });
    expect(await shouldAutoOpen(PAGE, 'sign-in')).toBe(false);
  });
});

describe('what an item fills', () => {
  it('a login: its identifier where either is asked, its password; a sign-up’s new one', () => {
    const login = { ...emptyItemContent('login'), email: 'ada@example.com', password: 'pw' };
    expect(fillValuesOf(login, 'sign-in')).toEqual({
      username: 'ada@example.com',
      email: 'ada@example.com',
      password: 'pw',
    });
    expect(fillValuesOf(login, 'sign-up')['new-password']).toBe('pw');
  });

  it('a login’s current code, in a code field', () => {
    const login = { ...emptyItemContent('login'), totp: 'JBSWY3DPEHPK3PXP' };
    expect(fillValuesOf(login, 'otp').otp).toMatch(/^\d{6}$/);
  });

  it('a card, its expiry both ways', () => {
    const card = {
      ...emptyItemContent('card'),
      number: '4111 1111 1111 1111',
      expiryMonth: '03',
      expiryYear: '2029',
    };
    expect(fillValuesOf(card, 'card')).toMatchObject({
      'cc-number': '4111111111111111',
      'cc-exp': '03/29',
      'cc-exp-month': '03',
      'cc-exp-year': '2029',
    });
  });
});

describe('signing in', () => {
  it('reads the address people type', () => {
    expect(normalizeCoreUrl('ismou.example.com/')).toBe('https://ismou.example.com');
    expect(normalizeCoreUrl('http://localhost:5173')).toBe('http://localhost:5173');
    expect(() => normalizeCoreUrl('http://ismou.example.com')).toThrow();
  });

  it('reads the ID token’s claims, accents included', () => {
    const payload = btoa(
      String.fromCharCode(...new TextEncoder().encode('{"sub":"1","name":"Zoé"}')),
    )
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    expect(idTokenClaims(`x.${payload}.y`)).toEqual({ sub: '1', name: 'Zoé' });
  });
});

describe('translations', () => {
  it('translates every text into French', () => {
    expect(untranslated(en, fr)).toEqual([]);
  });
});

describe('what a page sent', () => {
  const login = (id: string, username: string, password: string) => ({
    id,
    vaultId: 'v',
    revision: 0,
    trashedAt: null,
    createdAt: '',
    updatedAt: '',
    content: { ...emptyItemContent('login'), username, password, urls: ['https://example.com'] },
  });
  const data = (neverSave: string[] = []) =>
    ({
      key: {} as CryptoKey,
      vaults: [],
      settings: { revision: 0, content: { ...DEFAULT_SETTINGS, neverSave } },
      items: [login('a', 'ada', 'old')],
    }) as VaultData;
  const known = (username: string, password: string, previousPassword = '') => ({
    form: 'sign-in' as const,
    username,
    email: '',
    password,
    previousPassword,
  });
  const URL = 'https://login.example.com/';

  it('is nothing new when Pass knows it, or the site was set aside', () => {
    expect(classify(data(), URL, known('ada', 'old'))).toEqual({ skip: true });
    expect(classify(data(['login.example.com']), URL, known('grace', 'pw'))).toEqual({
      skip: true,
    });
  });

  it('changes a known login’s password, found by its name or its previous password', () => {
    expect(classify(data(), URL, known('ADA', 'new'))).toEqual({ skip: false, itemId: 'a' });
    expect(classify(data(), URL, known('', 'new', 'old'))).toEqual({ skip: false, itemId: 'a' });
  });

  it('is a new login otherwise', () => {
    expect(classify(data(), URL, known('grace', 'pw'))).toEqual({ skip: false });
    expect(classify(data(), 'https://other.com/', known('ada', 'old'))).toEqual({ skip: false });
  });
});
