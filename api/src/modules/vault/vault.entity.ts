import type { Kdf } from '@ismou-workspace/pass-contracts';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/*
 * Pass' tables. What is encrypted (`content`, the wrapped keys) the server never reads: it keeps
 * it, checks its size, and nothing else.
 */

/** Each account's vault key, wrapped by its master password and by its recovery key. */
export const vaultKeys = sqliteTable('vault_keys', {
  /** Account id (OIDC `sub`). */
  accountId: text().primaryKey(),
  kdf: text({ mode: 'json' }).$type<Kdf>().notNull(),
  salt: text().notNull(),
  byPassword: text().notNull(),
  byRecovery: text().notNull(),
  revision: integer().notNull().default(0),
  createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
});

/** The groups of items: their name and colour encrypted. */
export const vaults = sqliteTable(
  'vaults',
  {
    /** Chosen by the client (a UUID): the content is bound to it. */
    id: text().primaryKey(),
    accountId: text().notNull(),
    content: text().notNull(),
    revision: integer().notNull().default(0),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('vaults_account_id_index').on(table.accountId)],
);

/** Logins, cards, identities, notes: everything encrypted but their vault and the trash. */
export const items = sqliteTable(
  'items',
  {
    id: text().primaryKey(),
    accountId: text().notNull(),
    /** A vault of the account, or one deleted since (its items then show in the first one). */
    vaultId: text().notNull(),
    content: text().notNull(),
    revision: integer().notNull().default(0),
    trashedAt: integer({ mode: 'timestamp_ms' }),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    index('items_account_id_index').on(table.accountId),
    index('items_trashed_at_index').on(table.trashedAt),
  ],
);

/** Each account's settings, encrypted. */
export const settings = sqliteTable('settings', {
  accountId: text().primaryKey(),
  content: text().notNull(),
  revision: integer().notNull().default(0),
  updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
});
