import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type PinUnlock, setUpPin, unlockWithPassword, unlockWithPin } from '../vault/index.ts';
import { fetchVaultKey, forgetAllPins, forgetPin, PinRefusedError, pinServer } from './pass.api.ts';
import { useVaultSession } from './vault-session.tsx';

/** Where a device keeps what unlocks it with its PIN (the web: `localStorage`; the extension: its local storage). */
export interface PinStore {
  load(): Promise<PinUnlock | undefined>;
  save(pin: PinUnlock): Promise<void>;
  clear(): Promise<void>;
}

/** Not the server's: this device's alone, never a live-update topic. */
const PIN_QUERY_KEY = ['device-pin'] as const;

/** This device's PIN setup, `null` without one. */
export function useDevicePin(store: PinStore) {
  return useQuery({
    queryKey: PIN_QUERY_KEY,
    queryFn: async () => (await store.load()) ?? null,
    staleTime: Number.POSITIVE_INFINITY,
  });
}

/** Sets a PIN on this device, the master password proving it is the person. */
export function useSetUpPin(store: PinStore) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ pin, password }: { pin: string; password: string }) => {
      const record = await fetchVaultKey();
      if (!record) throw new Error('The vault is not set up.');
      const vaultKey = await unlockWithPassword(record, password);
      const previous = await store.load();
      const unlock = await setUpPin(pin, vaultKey, pinServer);
      await store.save(unlock);
      if (previous) await forgetPin(previous.unlockKeyId).catch(() => {});
      queryClient.setQueryData(PIN_QUERY_KEY, unlock);
    },
  });
}

/**
 * Unlocks with this device's PIN (`PinRefusedError`: wrong, or forgotten after too many tries,
 * when this device's setup goes too).
 */
export function useUnlockWithPin(store: PinStore) {
  const queryClient = useQueryClient();
  const session = useVaultSession();
  return useMutation({
    mutationFn: async (pin: string) => {
      const stored = await store.load();
      if (!stored) throw new PinRefusedError('forgotten', 0);
      try {
        await session.open(await unlockWithPin(stored, pin, pinServer));
      } catch (error) {
        if (error instanceof PinRefusedError && error.reason === 'forgotten') {
          await store.clear();
          queryClient.setQueryData(PIN_QUERY_KEY, null);
        }
        throw error;
      }
    },
  });
}

/** Removes this device's PIN. */
export function useRemovePin(store: PinStore) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const stored = await store.load();
      await store.clear();
      if (stored) await forgetPin(stored.unlockKeyId).catch(() => {});
      queryClient.setQueryData(PIN_QUERY_KEY, null);
    },
  });
}

/** Forgets every device's PIN, this one's too. */
export function useForgetAllPins(store: PinStore) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await forgetAllPins();
      await store.clear();
      queryClient.setQueryData(PIN_QUERY_KEY, null);
    },
  });
}
