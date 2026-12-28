import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PASS_TOPICS, type VaultKey } from '../index.ts';
import {
  importVaultKey,
  rewrapWithNewRecoveryKey,
  rewrapWithPassword,
  setUpVaultKey,
  unlockWithPassword,
  unlockWithRecoveryKey,
  type VaultColor,
} from '../vault/index.ts';
import { createVaultKey, deleteEverything, fetchVaultKey, updateVaultKey } from './pass.api.ts';
import { createVaultRecord } from './vault-actions.ts';
import { useVaultSession } from './vault-session.tsx';

export const VAULT_KEY_QUERY_KEY = [PASS_TOPICS.vaultKey] as const;

/** The account's wrapped vault key: `null` before the vault is set up. */
export function useVaultKeyRecord() {
  return useQuery({
    queryKey: VAULT_KEY_QUERY_KEY,
    queryFn: ({ signal }) => fetchVaultKey(signal),
  });
}

function useRecord(): () => Promise<VaultKey> {
  const queryClient = useQueryClient();
  return async () => {
    const record = await queryClient.fetchQuery({
      queryKey: VAULT_KEY_QUERY_KEY,
      queryFn: ({ signal }) => fetchVaultKey(signal),
      staleTime: 0,
    });
    if (!record) throw new Error('The vault is not set up.');
    return record;
  };
}

export interface SetUpInput {
  password: string;
  /** The first vault, named in the person's language. */
  vault: { name: string; color: VaultColor };
}

/** Sets the vault up: its keys, its first vault; opens it. Answers the recovery key to show. */
export function useSetUpVault() {
  const queryClient = useQueryClient();
  const session = useVaultSession();
  return useMutation({
    mutationFn: async ({ password, vault }: SetUpInput) => {
      const setup = await setUpVaultKey(password);
      const record = await createVaultKey(setup.input);
      await createVaultRecord(await importVaultKey(setup.vaultKey), vault);
      queryClient.setQueryData(VAULT_KEY_QUERY_KEY, record);
      await session.open(setup.vaultKey);
      return setup.recoveryKey;
    },
  });
}

/** Unlocks with the master password (`WrongPasswordError` when it is wrong). */
export function useUnlock() {
  const session = useVaultSession();
  const record = useRecord();
  return useMutation({
    mutationFn: async (password: string) => {
      const raw = await unlockWithPassword(await record(), password);
      await session.open(raw);
      return raw;
    },
  });
}

/**
 * Unlocks with the recovery key and sets a new master password (`WrongRecoveryKeyError` when the
 * key is wrong).
 */
export function useRecover() {
  const queryClient = useQueryClient();
  const session = useVaultSession();
  const record = useRecord();
  return useMutation({
    mutationFn: async ({ recoveryKey, password }: { recoveryKey: string; password: string }) => {
      const current = await record();
      const raw = await unlockWithRecoveryKey(current, recoveryKey);
      const updated = await updateVaultKey(await rewrapWithPassword(current, raw, password));
      queryClient.setQueryData(VAULT_KEY_QUERY_KEY, updated);
      await session.open(raw);
    },
  });
}

/** A new master password, the current one proving it is the person. */
export function useChangePassword() {
  const queryClient = useQueryClient();
  const record = useRecord();
  return useMutation({
    mutationFn: async ({ current, next }: { current: string; next: string }) => {
      const stored = await record();
      const raw = await unlockWithPassword(stored, current);
      const updated = await updateVaultKey(await rewrapWithPassword(stored, raw, next));
      queryClient.setQueryData(VAULT_KEY_QUERY_KEY, updated);
    },
  });
}

/** A new recovery key (the old one stops working), the master password proving it is the person. */
export function useNewRecoveryKey() {
  const queryClient = useQueryClient();
  const record = useRecord();
  return useMutation({
    mutationFn: async (password: string) => {
      const stored = await record();
      const raw = await unlockWithPassword(stored, password);
      const { update, recoveryKey } = await rewrapWithNewRecoveryKey(stored, raw);
      queryClient.setQueryData(VAULT_KEY_QUERY_KEY, await updateVaultKey(update));
      return recoveryKey;
    },
  });
}

/** Deletes the whole vault, the master password proving it is the person. */
export function useDeleteEverything() {
  const queryClient = useQueryClient();
  const session = useVaultSession();
  const record = useRecord();
  return useMutation({
    mutationFn: async (password: string) => {
      await unlockWithPassword(await record(), password);
      await deleteEverything();
      await session.lock();
      queryClient.setQueryData(VAULT_KEY_QUERY_KEY, null);
    },
  });
}

/** Checks the master password without changing anything (before an export). */
export function useCheckPassword() {
  const record = useRecord();
  return useMutation({
    mutationFn: async (password: string) => {
      await unlockWithPassword(await record(), password);
    },
  });
}
