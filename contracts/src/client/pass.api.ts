import { ApiError, fetchJson, fetchNoContent } from '@ismou-workspace/app-client';
import { fillPath } from '@ismou-workspace/contracts';
import { z } from 'zod';
import {
  type ItemImport,
  type ItemInput,
  ItemSchema,
  type ItemUpdate,
  PASS_API_PATHS,
  type SettingsInput,
  SettingsSchema,
  UnlockKeySecretSchema,
  type VaultInput,
  type VaultKey,
  type VaultKeyInput,
  VaultKeySchema,
  type VaultKeyUpdate,
  VaultSchema,
  type VaultUpdate,
} from '../index.ts';
import type { PinServer } from '../vault/index.ts';

/* Pass' API, as its clients call it (through the runtime's transport: a page's, the extension's). */

/** The account's vault key; `null` before the vault is set up. */
export async function fetchVaultKey(signal?: AbortSignal): Promise<VaultKey | null> {
  try {
    return await fetchJson(PASS_API_PATHS.vaultKey, VaultKeySchema, { signal });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export function createVaultKey(input: VaultKeyInput) {
  return fetchJson(PASS_API_PATHS.vaultKey, VaultKeySchema, { method: 'POST', body: input });
}

export function updateVaultKey(update: VaultKeyUpdate) {
  return fetchJson(PASS_API_PATHS.vaultKey, VaultKeySchema, { method: 'PUT', body: update });
}

/** Deletes everything of the account's vault, to start over. */
export function deleteEverything() {
  return fetchNoContent(PASS_API_PATHS.vaultKey, { method: 'DELETE' });
}

export function fetchVaults(signal?: AbortSignal) {
  return fetchJson(PASS_API_PATHS.vaults, z.array(VaultSchema), { signal });
}

export function createVault(input: VaultInput) {
  return fetchJson(PASS_API_PATHS.vaults, VaultSchema, { method: 'POST', body: input });
}

const vaultPath = (vaultId: string) => fillPath(PASS_API_PATHS.vault, { vaultId });

export function updateVault(vaultId: string, update: VaultUpdate) {
  return fetchJson(vaultPath(vaultId), VaultSchema, { method: 'PUT', body: update });
}

export function deleteVault(vaultId: string) {
  return fetchNoContent(vaultPath(vaultId), { method: 'DELETE' });
}

export function fetchItems(signal?: AbortSignal) {
  return fetchJson(PASS_API_PATHS.items, z.array(ItemSchema), { signal });
}

export function createItem(input: ItemInput) {
  return fetchJson(PASS_API_PATHS.items, ItemSchema, { method: 'POST', body: input });
}

export function importItems(input: ItemImport) {
  return fetchJson(PASS_API_PATHS.itemsImport, z.array(ItemSchema), {
    method: 'POST',
    body: input,
  });
}

const itemPath = (itemId: string) => fillPath(PASS_API_PATHS.item, { itemId });

export function updateItem(itemId: string, update: ItemUpdate) {
  return fetchJson(itemPath(itemId), ItemSchema, { method: 'PUT', body: update });
}

export function deleteItem(itemId: string) {
  return fetchNoContent(itemPath(itemId), { method: 'DELETE' });
}

export function emptyTrash() {
  return fetchNoContent(PASS_API_PATHS.trash, { method: 'DELETE' });
}

export function fetchSettings(signal?: AbortSignal) {
  return fetchJson(PASS_API_PATHS.settings, SettingsSchema, { signal });
}

export function saveSettings(input: SettingsInput) {
  return fetchJson(PASS_API_PATHS.settings, SettingsSchema, { method: 'PUT', body: input });
}

/** Forgets every device's PIN: each unlocks with the master password again. */
export function forgetAllPins() {
  return fetchNoContent(PASS_API_PATHS.unlockKeys, { method: 'DELETE' });
}

export function forgetPin(unlockKeyId: string) {
  return fetchNoContent(fillPath(PASS_API_PATHS.unlockKey, { unlockKeyId }), {
    method: 'DELETE',
  });
}

/** A wrong PIN (`attempt` refused), or a PIN forgotten after too many (`forgotten`). */
export class PinRefusedError extends Error {
  override readonly name = 'PinRefusedError';
  readonly reason: 'wrong' | 'forgotten';

  constructor(reason: 'wrong' | 'forgotten') {
    super(reason === 'wrong' ? 'The PIN is wrong.' : 'The PIN was forgotten.');
    this.reason = reason;
  }
}

/** Pass' server, as unlocking with a PIN needs it. */
export const pinServer: PinServer = {
  register: (verifier) =>
    fetchJson(PASS_API_PATHS.unlockKeys, UnlockKeySecretSchema, {
      method: 'POST',
      body: { verifier },
    }),
  secret: async (unlockKeyId, verifier) => {
    try {
      const answer = await fetchJson(
        fillPath(PASS_API_PATHS.unlockKeySecret, { unlockKeyId }),
        UnlockKeySecretSchema,
        { method: 'POST', body: { verifier } },
      );
      return answer.secret;
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) throw new PinRefusedError('wrong');
      if (error instanceof ApiError && error.status === 404) {
        throw new PinRefusedError('forgotten');
      }
      throw error;
    }
  },
};
