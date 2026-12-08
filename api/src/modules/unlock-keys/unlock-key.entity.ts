import { randomUUID } from 'node:crypto';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * A device's PIN: the server keeps the secret the device needs to unlock with it, and releases it
 * only against the PIN's verifier, counting the wrong ones.
 */
export const unlockKeys = sqliteTable(
  'unlock_keys',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    accountId: text().notNull(),
    /** SHA-256 of the PIN's verifier: a stolen database can't answer for the PIN. */
    verifierHash: text().notNull(),
    /** 32 random bytes, base64url. */
    secret: text().notNull(),
    failedAttempts: integer().notNull().default(0),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    lastUsedAt: integer({ mode: 'timestamp_ms' }),
  },
  (table) => [index('unlock_keys_account_id_index').on(table.accountId)],
);
