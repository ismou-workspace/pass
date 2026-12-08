import type { CoreChangesClient } from '@ismou-workspace/app-server';
import {
  ITEMS_MAX,
  type Item,
  type ItemInput,
  type ItemUpdate,
  PASS_TOPICS,
  type Settings,
  type SettingsInput,
  TRASH_TTL_MS,
  VAULTS_MAX,
  type Vault,
  type VaultInput,
  type VaultKey,
  type VaultKeyInput,
  type VaultKeyUpdate,
  type VaultUpdate,
} from '@ismou-workspace/pass-contracts';
import { HTTPException } from 'hono/http-exception';
import type { VaultRepository } from './vault.repository';

export interface VaultServiceOptions {
  vaults: VaultRepository;
  /** Reports which topics of whose vault changed, for live updates (fire and forget). */
  changes?: Pick<CoreChangesClient, 'topic'>;
  /** Forgets every PIN of the account (the vault deleted). */
  forgetPins: (accountId: string) => void;
  now?: () => Date;
}

type Topic = (typeof PASS_TOPICS)[keyof typeof PASS_TOPICS];

const notFound = (what: string) => new HTTPException(404, { message: `${what} not found.` });
const conflict = () =>
  new HTTPException(409, { message: 'It changed elsewhere since it was read: read it again.' });

/**
 * The rules of each account's vault. The server can't read what it stores: it keeps each account
 * to its own rows, refuses writes from a stale read (revisions), bounds sizes, and empties
 * trashes.
 */
export function createVaultService({
  vaults: repository,
  changes,
  forgetPins,
  now = () => new Date(),
}: VaultServiceOptions) {
  const changed = (accountId: string, ...topics: Topic[]) => {
    for (const topic of topics) void changes?.topic(accountId, topic);
  };

  /** Writes need a vault set up: items encrypted with no key to read them would be lost. */
  function requireKey(accountId: string): void {
    if (!repository.findVaultKey(accountId)) {
      throw new HTTPException(409, { message: 'The vault is not set up.' });
    }
  }

  function requireNewItemIds(inputs: readonly ItemInput[]): void {
    const ids = inputs.map(({ id }) => id);
    if (new Set(ids).size !== ids.length || repository.takenItemIds(ids).length > 0) {
      throw new HTTPException(409, { message: 'An item with this id exists.' });
    }
  }

  /** Items go into the account's own vaults. */
  function requireVaults(accountId: string, vaultIds: Iterable<string>): void {
    for (const vaultId of new Set(vaultIds)) {
      if (!repository.findVault(accountId, vaultId)) throw notFound('Vault');
    }
  }

  function requireRoomFor(accountId: string, count: number): void {
    if (repository.countItems(accountId) + count > ITEMS_MAX) {
      throw new HTTPException(409, { message: `A vault holds at most ${ITEMS_MAX} items.` });
    }
  }

  return {
    vaultKey(accountId: string): VaultKey {
      const key = repository.findVaultKey(accountId);
      if (!key) throw notFound('Vault key');
      return key;
    },

    setUp(accountId: string, input: VaultKeyInput): VaultKey {
      const created = repository.transaction(() => {
        if (repository.findVaultKey(accountId)) return undefined;
        return repository.createVaultKey(accountId, input, now());
      });
      if (!created) throw new HTTPException(409, { message: 'The vault is set up already.' });
      changed(accountId, PASS_TOPICS.vaultKey);
      return created;
    },

    updateVaultKey(accountId: string, { revision, ...input }: VaultKeyUpdate): VaultKey {
      const updated = repository.updateVaultKey(accountId, revision, input, now());
      if (!updated) {
        if (!repository.findVaultKey(accountId)) throw notFound('Vault key');
        throw conflict();
      }
      changed(accountId, PASS_TOPICS.vaultKey);
      return updated;
    },

    /** Deletes everything of the account's vault, its PINs too: to start over. */
    deleteEverything(accountId: string): void {
      repository.transaction(() => repository.deleteAccountData(accountId));
      forgetPins(accountId);
      changed(
        accountId,
        PASS_TOPICS.vaultKey,
        PASS_TOPICS.vaults,
        PASS_TOPICS.items,
        PASS_TOPICS.settings,
      );
    },

    listVaults(accountId: string): Vault[] {
      return repository.listVaults(accountId);
    },

    createVault(accountId: string, input: VaultInput): Vault {
      requireKey(accountId);
      const vault = repository.transaction(() => {
        if (repository.vaultIdTaken(input.id)) {
          throw new HTTPException(409, { message: 'A vault with this id exists.' });
        }
        if (repository.countVaults(accountId) >= VAULTS_MAX) {
          throw new HTTPException(409, { message: `An account has at most ${VAULTS_MAX} vaults.` });
        }
        return repository.createVault(accountId, input, now());
      });
      changed(accountId, PASS_TOPICS.vaults);
      return vault;
    },

    updateVault(accountId: string, vaultId: string, { revision, content }: VaultUpdate): Vault {
      const vault = repository.updateVault(accountId, vaultId, revision, content, now());
      if (!vault) {
        if (!repository.findVault(accountId, vaultId)) throw notFound('Vault');
        throw conflict();
      }
      changed(accountId, PASS_TOPICS.vaults);
      return vault;
    },

    /** Deletes a vault; its items go to the trash, where they stay restorable for a while. */
    deleteVault(accountId: string, vaultId: string): void {
      const trashed = repository.transaction(() => {
        if (!repository.deleteVault(accountId, vaultId)) throw notFound('Vault');
        return repository.trashItemsOfVault(accountId, vaultId, now());
      });
      changed(accountId, PASS_TOPICS.vaults);
      if (trashed > 0) changed(accountId, PASS_TOPICS.items);
    },

    listItems(accountId: string): Item[] {
      return repository.listItems(accountId);
    },

    createItems(accountId: string, inputs: readonly ItemInput[]): Item[] {
      requireKey(accountId);
      const created = repository.transaction(() => {
        requireVaults(
          accountId,
          inputs.map(({ vaultId }) => vaultId),
        );
        requireNewItemIds(inputs);
        requireRoomFor(accountId, inputs.length);
        return repository.createItems(accountId, inputs, now());
      });
      changed(accountId, PASS_TOPICS.items);
      return created;
    },

    updateItem(accountId: string, itemId: string, update: ItemUpdate): Item {
      const at = now();
      const current = repository.findItem(accountId, itemId);
      if (!current) throw notFound('Item');
      if (update.vaultId !== undefined) requireVaults(accountId, [update.vaultId]);
      const trashedAt =
        update.trashed === undefined
          ? undefined
          : update.trashed
            ? current.trashedAt
              ? new Date(current.trashedAt)
              : at
            : null;
      const item = repository.updateItem(
        accountId,
        itemId,
        update.revision,
        { content: update.content, vaultId: update.vaultId, trashedAt },
        at,
      );
      if (!item) throw conflict();
      changed(accountId, PASS_TOPICS.items);
      return item;
    },

    deleteItem(accountId: string, itemId: string): void {
      if (!repository.deleteItem(accountId, itemId)) throw notFound('Item');
      changed(accountId, PASS_TOPICS.items);
    },

    emptyTrash(accountId: string): void {
      if (repository.emptyTrash(accountId) > 0) changed(accountId, PASS_TOPICS.items);
    },

    /** Deletes what stayed in the trashes longer than `TRASH_TTL_MS`; returns how many. */
    purgeTrashes(): number {
      const owners = repository.purgeTrash(new Date(now().getTime() - TRASH_TTL_MS));
      for (const accountId of new Set(owners)) changed(accountId, PASS_TOPICS.items);
      return owners.length;
    },

    settings(accountId: string): Settings {
      return repository.findSettings(accountId) ?? { content: null, revision: 0 };
    },

    saveSettings(accountId: string, { revision, content }: SettingsInput): Settings {
      requireKey(accountId);
      const saved = repository.saveSettings(accountId, revision, content, now());
      if (!saved) throw conflict();
      changed(accountId, PASS_TOPICS.settings);
      return saved;
    },

    /** The account is gone: everything it kept goes. */
    deleteForAccount(accountId: string): void {
      repository.transaction(() => repository.deleteAccountData(accountId));
      forgetPins(accountId);
    },
  };
}

export type VaultService = ReturnType<typeof createVaultService>;
