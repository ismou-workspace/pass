import { PlatformProvider, relayed } from '@ismou-workspace/app-react';
import {
  APP_PROTOCOL_PATHS,
  type AppSessionState,
  CORE_API_PATHS,
  DEFAULT_PREFERENCES,
} from '@ismou-workspace/contracts';
import {
  type Item,
  PASS_API_PATHS,
  type Settings,
  type Vault,
  type VaultKey,
} from '@ismou-workspace/pass-contracts';
import {
  memoryKeyStore,
  useVaultSession,
  type VaultKeyStore,
  VaultSessionProvider,
} from '@ismou-workspace/pass-contracts/client';
import {
  DEFAULT_SETTINGS,
  decryptItems,
  encryptItemContent,
  encryptSettings,
  encryptVaultContent,
  type ItemContentInput,
  importVaultKey,
  type SettingsContent,
  setUpVaultKey,
  type VaultContent,
} from '@ismou-workspace/pass-contracts/vault';
import { createQueryClient } from '@ismou-workspace/web-kit';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { vi } from 'vitest';
import { appRoutes } from '../../src/app.router';

export const ME = '1f0c6a52-8a39-4c43-9d55-0f6c1b0e2a11';
export const PASSWORD = 'correct horse battery staple 42';
const NOW = '2026-12-01T10:00:00.000Z';

const account = {
  id: ME,
  email: 'ada@example.com',
  name: 'Ada',
  avatar: { kind: 'generated' as const, seed: '7a2b1c9d-3e4f-4a5b-8c6d-7e8f9a0b1c2d' },
};

/** The vault's key and record, made once: deriving it from the password takes a while. */
const setup = setUpVaultKey(PASSWORD);

export interface SentRequest {
  method: string;
  path: string;
  body: unknown;
}

export interface PassAppOptions {
  path?: string;
  /** Titles of logins, or whole contents. */
  items?: (ItemContentInput & { trashed?: boolean; vault?: number })[];
  vaults?: VaultContent[];
  settings?: Partial<SettingsContent>;
  /** Before the vault is set up. */
  fresh?: boolean;
  locked?: boolean;
  intercept?: (request: SentRequest) => Response | undefined;
  /** In place of the whole app: something that needs its providers and its server. */
  element?: ReactNode;
  /** `false`: the element renders locked too. */
  gated?: boolean;
}

export const login = (title: string, more: Partial<ItemContentInput> = {}) =>
  ({
    type: 'login',
    title,
    username: 'ada',
    password: `${title}-Secret-9!kd`,
    urls: [`https://${title.toLowerCase()}.example`],
    ...more,
  }) as ItemContentInput & { trashed?: boolean; vault?: number };

const json = (value: unknown, status = 200) => Response.json(value, { status });
const none = () => new Response(null, { status: 204 });
const missing = () => json({ error: { message: 'Not found.' } }, 404);

/** What a test renders by itself waits, as the pages do, for the vault to be open. */
function Unlocked({ children }: { children: ReactNode }) {
  return useVaultSession().state.status === 'unlocked' ? children : null;
}

/** The web client over a small in-memory Pass server, unlocked unless told otherwise. */
export async function renderPassApp({
  path = '/',
  items = [],
  vaults = [{ name: 'Personal', color: 'blue' }],
  settings,
  fresh = false,
  locked = false,
  intercept,
  element,
  gated = true,
}: PassAppOptions = {}) {
  const made = await setup;
  const key = await importVaultKey(made.vaultKey);
  let record: VaultKey | null = fresh
    ? null
    : { ...made.input, revision: 1, createdAt: NOW, updatedAt: NOW };

  const state = {
    vaults: [] as Vault[],
    items: [] as Item[],
    settings: { content: null, revision: 0 } as Settings,
  };
  if (!fresh) {
    for (const content of vaults) {
      const id = crypto.randomUUID();
      state.vaults.push({
        id,
        content: await encryptVaultContent(key, id, content),
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
      });
    }
    for (const { trashed, vault = 0, ...content } of items) {
      const id = crypto.randomUUID();
      state.items.push({
        id,
        vaultId: state.vaults[vault]?.id ?? crypto.randomUUID(),
        content: await encryptItemContent(key, id, content),
        revision: 1,
        trashedAt: trashed ? NOW : null,
        createdAt: NOW,
        updatedAt: NOW,
      });
    }
    if (settings) {
      state.settings = {
        content: await encryptSettings(key, { ...DEFAULT_SETTINGS, ...settings }),
        revision: 1,
      };
    }
  }

  const sent: SentRequest[] = [];
  const conflict = () => json({ error: { message: 'Changed elsewhere.' } }, 409);
  const touch = (item: Item, change: Partial<Item>) => {
    Object.assign(item, change, { revision: item.revision + 1, updatedAt: NOW });
    return item;
  };

  function onUpdate(update: {
    id?: string;
    revision: number;
    content?: string;
    vaultId?: string;
    trashed?: boolean;
  }): Item | undefined {
    const item = state.items.find((one) => one.id === update.id);
    if (!item || item.revision !== update.revision) return undefined;
    return touch(item, {
      ...(update.content && { content: update.content }),
      ...(update.vaultId && { vaultId: update.vaultId }),
      ...(update.trashed !== undefined && { trashedAt: update.trashed ? NOW : null }),
    });
  }

  function answer(request: SentRequest): Response {
    const early = intercept?.(request);
    if (early) return early;
    const { method, path: asked, body } = request;
    if (asked === APP_PROTOCOL_PATHS.session) {
      const session: AppSessionState = {
        status: 'authenticated',
        appId: 'pass',
        account,
        permissions: ['account:read'],
        preferences: DEFAULT_PREFERENCES,
        administrator: false,
        coreUrl: 'http://core.test/',
      };
      return json(session);
    }
    if (asked === relayed(CORE_API_PATHS.launcher)) {
      return json({
        entries: [],
        bar: { url: 'http://core.test/bar' },
        administers: false,
        opens: [],
      });
    }
    if (asked === '/api/core/changes') {
      return new Response(new ReadableStream(), {
        headers: { 'content-type': 'text/event-stream' },
      });
    }
    if (asked.startsWith('/api/core/')) return json({});
    if (asked === PASS_API_PATHS.vaultKey) {
      if (method === 'GET') return record ? json(record) : missing();
      if (method === 'DELETE') {
        record = null;
        return none();
      }
      record = {
        ...(body as Omit<VaultKey, 'createdAt' | 'updatedAt' | 'revision'>),
        revision: (record?.revision ?? 0) + 1,
        createdAt: NOW,
        updatedAt: NOW,
      };
      return json(record);
    }
    if (asked === PASS_API_PATHS.vaults) {
      if (method === 'GET') return json(state.vaults);
      const input = body as { id: string; content: string };
      const vault = { ...input, revision: 1, createdAt: NOW, updatedAt: NOW };
      state.vaults.push(vault);
      return json(vault, 201);
    }
    if (asked.startsWith(`${PASS_API_PATHS.vaults}/`)) {
      const [, , , id, restoration] = asked.split('/');
      if (restoration) {
        const { content, items: back } = body as { content: string; items: { id: string }[] };
        const vault = { id: id ?? '', content, revision: 1, createdAt: NOW, updatedAt: NOW };
        state.vaults.push(vault);
        for (const { id: itemId } of back) {
          const item = state.items.find((one) => one.id === itemId);
          if (item) touch(item, { trashedAt: null, vaultId: vault.id });
        }
        return json(vault, 201);
      }
      const vault = state.vaults.find((one) => one.id === id);
      if (!vault) return missing();
      if (method === 'DELETE') {
        state.vaults.splice(state.vaults.indexOf(vault), 1);
        const gone = state.items.filter((one) => one.vaultId === id && !one.trashedAt);
        for (const item of gone) touch(item, { trashedAt: NOW });
        return json({ items: gone.map(({ id: itemId, revision }) => ({ id: itemId, revision })) });
      }
      Object.assign(vault, { content: (body as { content: string }).content });
      vault.revision += 1;
      return json(vault);
    }
    if (asked === PASS_API_PATHS.items) {
      if (method === 'GET') return json(state.items);
      const item = {
        ...(body as { id: string; vaultId: string; content: string }),
        revision: 1,
        trashedAt: null,
        createdAt: NOW,
        updatedAt: NOW,
      };
      state.items.push(item);
      return json(item, 201);
    }
    if (asked === PASS_API_PATHS.itemsImport) {
      const made = (
        body as { items: { id: string; vaultId: string; content: string }[] }
      ).items.map((input) => ({
        ...input,
        revision: 1,
        trashedAt: null,
        createdAt: NOW,
        updatedAt: NOW,
      }));
      state.items.push(...made);
      return json(made, 201);
    }
    if (asked === PASS_API_PATHS.itemsBatch) {
      const updates = (body as { items: Parameters<typeof onUpdate>[0][] }).items;
      const stale = updates.some(
        (update) => state.items.find((one) => one.id === update.id)?.revision !== update.revision,
      );
      return stale ? conflict() : json(updates.map(onUpdate));
    }
    if (asked === PASS_API_PATHS.itemsDeletion) {
      const gone = (body as { items: { id: string }[] }).items.map((one) => one.id);
      state.items = state.items.filter((one) => !gone.includes(one.id));
      return none();
    }
    if (asked === PASS_API_PATHS.trash) {
      state.items = state.items.filter((one) => !one.trashedAt);
      return none();
    }
    if (asked.startsWith(`${PASS_API_PATHS.items}/`)) {
      const id = asked.split('/').at(-1);
      if (method === 'DELETE') {
        state.items = state.items.filter((one) => one.id !== id);
        return none();
      }
      const item = onUpdate({ ...(body as { revision: number }), id });
      return item ? json(item) : conflict();
    }
    if (asked === PASS_API_PATHS.settings) {
      if (method === 'GET') return json(state.settings);
      const input = body as { content: string; revision: number };
      if (input.revision !== state.settings.revision) return conflict();
      state.settings = { content: input.content, revision: input.revision + 1 };
      return json(state.settings);
    }
    return missing();
  }

  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input), 'http://web.test');
      const request = {
        method: init?.method ?? 'GET',
        path: url.pathname,
        body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
      };
      sent.push(request);
      return answer(request);
    }),
  );

  let held: Uint8Array | undefined = locked || fresh ? undefined : made.vaultKey;
  const store: VaultKeyStore = {
    ...memoryKeyStore,
    load: async () => held,
    clear: async () => {
      held = undefined;
    },
  };
  const router = createMemoryRouter(
    element === undefined
      ? appRoutes
      : [{ path: '*', element: gated ? <Unlocked>{element}</Unlocked> : element }],
    { initialEntries: [path] },
  );
  const queryClient = createQueryClient();
  const view = render(
    <QueryClientProvider client={queryClient}>
      <PlatformProvider>
        <VaultSessionProvider store={store}>
          <RouterProvider router={router} />
        </VaultSessionProvider>
      </PlatformProvider>
    </QueryClientProvider>,
  );

  const requests = (method: string, part = '') =>
    sent.filter((one) => one.method === method && one.path.includes(part));
  /** The items the server holds, read with the key: what a client would see. */
  const read = async () => (await decryptItems(key, state.items)).items;

  return { router, state, requests, sent, queryClient, key, read, view };
}

/** Types into a field, as a person replacing what is in it. */
export const type = (field: HTMLElement, value: string) =>
  fireEvent.change(field, { target: { value } });

/** Sends the form a field is in (what pressing Enter does). */
export const submit = (field: HTMLElement) => {
  const form = field.closest('form');
  if (!form) throw new Error('Not in a form.');
  fireEvent.submit(form);
};
