import type {
  Item,
  ItemInput,
  Settings,
  Vault,
  VaultInput,
  VaultKey,
  VaultKeyInput,
  VaultRestoration,
} from '@ismou-workspace/pass-contracts';
import { and, count, eq, inArray, isNotNull, isNull, lt, sql } from 'drizzle-orm';
import type { PassDatabase } from '../../database/pass-database';
import { items, settings, vaultKeys, vaults } from './vault.entity';

const toVaultKey = (row: typeof vaultKeys.$inferSelect): VaultKey => ({
  kdf: row.kdf,
  salt: row.salt,
  byPassword: row.byPassword,
  byRecovery: row.byRecovery,
  revision: row.revision,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

const toVault = (row: typeof vaults.$inferSelect): Vault => ({
  id: row.id,
  content: row.content,
  revision: row.revision,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

const toItem = (row: typeof items.$inferSelect): Item => ({
  id: row.id,
  vaultId: row.vaultId,
  content: row.content,
  revision: row.revision,
  trashedAt: row.trashedAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

/** What an item's update sets: each field left out stays. */
export interface ItemChanges {
  content?: string;
  vaultId?: string;
  trashedAt?: Date | null;
}

/** Data access of the vaults: each account's rows only. */
export function createVaultRepository(database: PassDatabase) {
  const ownItem = (accountId: string, itemId: string) =>
    and(eq(items.accountId, accountId), eq(items.id, itemId));
  const ownVault = (accountId: string, vaultId: string) =>
    and(eq(vaults.accountId, accountId), eq(vaults.id, vaultId));

  return {
    transaction: <T>(work: () => T): T => database.transaction(() => work()),

    findVaultKey(accountId: string): VaultKey | undefined {
      const row = database.select().from(vaultKeys).where(eq(vaultKeys.accountId, accountId)).get();
      return row && toVaultKey(row);
    },

    createVaultKey(accountId: string, input: VaultKeyInput, now: Date): VaultKey {
      const row = database
        .insert(vaultKeys)
        .values({ accountId, ...input, revision: 0, createdAt: now, updatedAt: now })
        .returning()
        .get();
      return toVaultKey(row);
    },

    /** Replaces the wraps if the stored revision is the one read; `undefined` otherwise. */
    updateVaultKey(
      accountId: string,
      revision: number,
      input: VaultKeyInput,
      now: Date,
    ): VaultKey | undefined {
      const row = database
        .update(vaultKeys)
        .set({ ...input, revision: revision + 1, updatedAt: now })
        .where(and(eq(vaultKeys.accountId, accountId), eq(vaultKeys.revision, revision)))
        .returning()
        .get();
      return row && toVaultKey(row);
    },

    listVaults(accountId: string): Vault[] {
      return database
        .select()
        .from(vaults)
        .where(eq(vaults.accountId, accountId))
        .all()
        .map(toVault);
    },

    countVaults(accountId: string): number {
      return (
        database
          .select({ value: count() })
          .from(vaults)
          .where(eq(vaults.accountId, accountId))
          .get()?.value ?? 0
      );
    },

    findVault(accountId: string, vaultId: string): Vault | undefined {
      const row = database.select().from(vaults).where(ownVault(accountId, vaultId)).get();
      return row && toVault(row);
    },

    /** Whether the id is taken, by any account: ids are global. */
    vaultIdTaken(vaultId: string): boolean {
      return (
        database.select({ id: vaults.id }).from(vaults).where(eq(vaults.id, vaultId)).get() !==
        undefined
      );
    },

    createVault(accountId: string, input: VaultInput, now: Date): Vault {
      const row = database
        .insert(vaults)
        .values({ ...input, accountId, revision: 0, createdAt: now, updatedAt: now })
        .returning()
        .get();
      return toVault(row);
    },

    updateVault(
      accountId: string,
      vaultId: string,
      revision: number,
      content: string,
      now: Date,
    ): Vault | undefined {
      const row = database
        .update(vaults)
        .set({ content, revision: revision + 1, updatedAt: now })
        .where(and(ownVault(accountId, vaultId), eq(vaults.revision, revision)))
        .returning()
        .get();
      return row && toVault(row);
    },

    deleteVault(accountId: string, vaultId: string): boolean {
      return (
        database
          .delete(vaults)
          .where(ownVault(accountId, vaultId))
          .returning({ id: vaults.id })
          .get() !== undefined
      );
    },

    listItems(accountId: string): Item[] {
      return database.select().from(items).where(eq(items.accountId, accountId)).all().map(toItem);
    },

    countItems(accountId: string): number {
      return (
        database.select({ value: count() }).from(items).where(eq(items.accountId, accountId)).get()
          ?.value ?? 0
      );
    },

    findItem(accountId: string, itemId: string): Item | undefined {
      const row = database.select().from(items).where(ownItem(accountId, itemId)).get();
      return row && toItem(row);
    },

    /** The ids among these that are taken, by any account. */
    takenItemIds(itemIds: readonly string[]): string[] {
      if (itemIds.length === 0) return [];
      return database
        .select({ id: items.id })
        .from(items)
        .where(inArray(items.id, [...itemIds]))
        .all()
        .map(({ id }) => id);
    },

    createItems(accountId: string, inputs: readonly ItemInput[], now: Date): Item[] {
      if (inputs.length === 0) return [];
      return database
        .insert(items)
        .values(
          inputs.map((input) => ({
            ...input,
            accountId,
            revision: 0,
            trashedAt: null,
            createdAt: now,
            updatedAt: now,
          })),
        )
        .returning()
        .all()
        .map(toItem);
    },

    updateItem(
      accountId: string,
      itemId: string,
      revision: number,
      changes: ItemChanges,
      now: Date,
    ): Item | undefined {
      const row = database
        .update(items)
        .set({ ...changes, revision: revision + 1, updatedAt: now })
        .where(and(ownItem(accountId, itemId), eq(items.revision, revision)))
        .returning()
        .get();
      return row && toItem(row);
    },

    deleteItem(accountId: string, itemId: string): boolean {
      return (
        database
          .delete(items)
          .where(ownItem(accountId, itemId))
          .returning({ id: items.id })
          .get() !== undefined
      );
    },

    /** Puts a vault's items in the trash (those not there yet); returns them as they are now. */
    trashItemsOfVault(accountId: string, vaultId: string, now: Date): VaultRestoration['items'] {
      return database
        .update(items)
        .set({ trashedAt: now, updatedAt: now, revision: sql`${items.revision} + 1` })
        .where(
          and(eq(items.accountId, accountId), eq(items.vaultId, vaultId), isNull(items.trashedAt)),
        )
        .returning({ id: items.id, revision: items.revision })
        .all();
    },

    /** Takes an item of a vault out of the trash, if it hasn't changed since `revision`. */
    restoreItem(
      accountId: string,
      vaultId: string,
      itemId: string,
      revision: number,
      now: Date,
    ): boolean {
      return (
        database
          .update(items)
          .set({ trashedAt: null, updatedAt: now, revision: revision + 1 })
          .where(
            and(
              ownItem(accountId, itemId),
              eq(items.vaultId, vaultId),
              eq(items.revision, revision),
              isNotNull(items.trashedAt),
            ),
          )
          .returning({ id: items.id })
          .get() !== undefined
      );
    },

    /** Deletes the account's items in the trash; returns how many, and their length. */
    emptyTrash(accountId: string): { items: number; bytes: number } {
      const deleted = database
        .delete(items)
        .where(and(eq(items.accountId, accountId), isNotNull(items.trashedAt)))
        .returning({ content: items.content })
        .all();
      return {
        items: deleted.length,
        bytes: deleted.reduce((sum, { content }) => sum + content.length, 0),
      };
    },

    /** Deletes what has been in the trash since before `before`; returns whose. */
    purgeTrash(before: Date): string[] {
      return database
        .delete(items)
        .where(and(isNotNull(items.trashedAt), lt(items.trashedAt, before)))
        .returning({ accountId: items.accountId })
        .all()
        .map(({ accountId }) => accountId);
    },

    findSettings(accountId: string): Settings | undefined {
      const row = database.select().from(settings).where(eq(settings.accountId, accountId)).get();
      return row && { content: row.content, revision: row.revision };
    },

    /** Writes the settings if `revision` is the stored one (0 when there were none). */
    saveSettings(
      accountId: string,
      revision: number,
      content: string,
      now: Date,
    ): Settings | undefined {
      if (revision === 0) {
        const row = database
          .insert(settings)
          .values({ accountId, content, revision: 1, updatedAt: now })
          .onConflictDoNothing()
          .returning()
          .get();
        return row && { content: row.content, revision: row.revision };
      }
      const row = database
        .update(settings)
        .set({ content, revision: revision + 1, updatedAt: now })
        .where(and(eq(settings.accountId, accountId), eq(settings.revision, revision)))
        .returning()
        .get();
      return row && { content: row.content, revision: row.revision };
    },

    /** Deletes everything of the account's vault. */
    deleteAccountData(accountId: string): void {
      database.delete(items).where(eq(items.accountId, accountId)).run();
      database.delete(vaults).where(eq(vaults.accountId, accountId)).run();
      database.delete(settings).where(eq(settings.accountId, accountId)).run();
      database.delete(vaultKeys).where(eq(vaultKeys.accountId, accountId)).run();
    },
  };
}

export type VaultRepository = ReturnType<typeof createVaultRepository>;
