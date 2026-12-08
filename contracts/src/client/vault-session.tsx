import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { PASS_TOPICS } from '../index.ts';
import { importVaultKey } from '../vault/index.ts';

/**
 * Where a client keeps the vault key while unlocked. The web keeps it in the page's memory only
 * (`memoryKeyStore`); the extension in its session storage, shared by its pages and its
 * background, gone with the browser.
 */
export interface VaultKeyStore {
  /** The key unlocked before this page opened, if any. */
  load(): Promise<Uint8Array | undefined>;
  save(raw: Uint8Array): Promise<void>;
  clear(): Promise<void>;
  /** Calls `listener` when another context locked or unlocked; returns how to stop. */
  subscribe?(listener: () => void): () => void;
}

/** A page's memory: nothing survives it. */
export const memoryKeyStore: VaultKeyStore = {
  load: async () => undefined,
  save: async () => {},
  clear: async () => {},
};

export type VaultSessionState =
  | { status: 'loading' }
  | { status: 'locked' }
  | { status: 'unlocked'; key: CryptoKey };

export interface VaultSession {
  state: VaultSessionState;
  /** Opens the vault with its key, unwrapped by the caller. */
  open(raw: Uint8Array): Promise<void>;
  /** Locks: forgets the key and everything decrypted. */
  lock(): Promise<void>;
}

const VaultSessionContext = createContext<VaultSession | null>(null);

/** The queries holding decrypted data: dropped when the vault locks. */
export const DECRYPTED_QUERY_ROOTS = [PASS_TOPICS.items, PASS_TOPICS.vaults, PASS_TOPICS.settings];

export interface VaultSessionProviderProps {
  store: VaultKeyStore;
  children: ReactNode;
}

/** Holds whether the vault is unlocked, and its key while it is. */
export function VaultSessionProvider({ store, children }: VaultSessionProviderProps) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<VaultSessionState>({ status: 'loading' });
  const generation = useRef(0);

  const forgetDecrypted = useCallback(() => {
    for (const root of DECRYPTED_QUERY_ROOTS) queryClient.removeQueries({ queryKey: [root] });
  }, [queryClient]);

  const reload = useCallback(async () => {
    const current = ++generation.current;
    const raw = await store.load().catch(() => undefined);
    const next: VaultSessionState = raw
      ? { status: 'unlocked', key: await importVaultKey(raw) }
      : { status: 'locked' };
    if (current !== generation.current) return;
    if (next.status === 'locked') forgetDecrypted();
    setState(next);
  }, [store, forgetDecrypted]);

  useEffect(() => {
    void reload();
    return store.subscribe?.(() => void reload());
  }, [store, reload]);

  const open = useCallback(
    async (raw: Uint8Array) => {
      generation.current++;
      await store.save(raw);
      setState({ status: 'unlocked', key: await importVaultKey(raw) });
    },
    [store],
  );

  const lock = useCallback(async () => {
    generation.current++;
    await store.clear();
    forgetDecrypted();
    setState({ status: 'locked' });
  }, [store, forgetDecrypted]);

  const session = useMemo(() => ({ state, open, lock }), [state, open, lock]);
  return <VaultSessionContext.Provider value={session}>{children}</VaultSessionContext.Provider>;
}

export function useVaultSession(): VaultSession {
  const session = useContext(VaultSessionContext);
  if (!session) throw new Error('useVaultSession must be used under a VaultSessionProvider.');
  return session;
}

/** The vault key, `undefined` while locked. */
export function useVaultKey(): CryptoKey | undefined {
  const { state } = useVaultSession();
  return state.status === 'unlocked' ? state.key : undefined;
}

/** The vault key, under a screen shown only while unlocked. */
export function useUnlockedKey(): CryptoKey {
  const key = useVaultKey();
  if (!key) throw new Error('The vault is locked.');
  return key;
}
