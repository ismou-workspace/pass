import { randomBytes } from 'node:crypto';
import {
  UNLOCK_KEY_MAX_ATTEMPTS,
  UNLOCK_KEYS_MAX,
  type UnlockKeySecret,
} from '@ismou-workspace/pass-contracts';
import { constantTimeEqual, sha256 } from '@ismou-workspace/server-kit';
import { and, count, eq } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import type { PassDatabase } from '../../database/pass-database';
import { unlockKeys } from './unlock-key.entity';

export interface UnlockKeyServiceOptions {
  database: PassDatabase;
  now?: () => Date;
}

const forgotten = () => new HTTPException(404, { message: 'This PIN was forgotten.' });

/**
 * The server's half of unlocking with a PIN: a secret per device, released against the PIN's
 * verifier, forgotten after `UNLOCK_KEY_MAX_ATTEMPTS` wrong ones in a row.
 */
export function createUnlockKeyService({
  database,
  now = () => new Date(),
}: UnlockKeyServiceOptions) {
  const own = (accountId: string, id: string) =>
    and(eq(unlockKeys.accountId, accountId), eq(unlockKeys.id, id));

  return {
    register(accountId: string, verifier: string): UnlockKeySecret {
      return database.transaction((transaction) => {
        const existing =
          transaction
            .select({ value: count() })
            .from(unlockKeys)
            .where(eq(unlockKeys.accountId, accountId))
            .get()?.value ?? 0;
        if (existing >= UNLOCK_KEYS_MAX) {
          throw new HTTPException(409, {
            message: `At most ${UNLOCK_KEYS_MAX} devices unlock with a PIN.`,
          });
        }
        const secret = randomBytes(32).toString('base64url');
        const row = transaction
          .insert(unlockKeys)
          .values({ accountId, verifierHash: sha256(verifier), secret, createdAt: now() })
          .returning()
          .get();
        return { id: row.id, secret };
      });
    },

    /**
     * The secret, for the right verifier; a wrong one counts and says how many tries are left,
     * the last one forgets the PIN.
     */
    secret(
      accountId: string,
      id: string,
      verifier: string,
    ): UnlockKeySecret | { attemptsLeft: number } {
      const row = database.select().from(unlockKeys).where(own(accountId, id)).get();
      if (!row) throw forgotten();
      if (constantTimeEqual(row.verifierHash, sha256(verifier))) {
        database
          .update(unlockKeys)
          .set({ failedAttempts: 0, lastUsedAt: now() })
          .where(own(accountId, id))
          .run();
        return { id: row.id, secret: row.secret };
      }
      const attemptsLeft = UNLOCK_KEY_MAX_ATTEMPTS - row.failedAttempts - 1;
      if (attemptsLeft <= 0) {
        database.delete(unlockKeys).where(own(accountId, id)).run();
        throw forgotten();
      }
      database
        .update(unlockKeys)
        .set({ failedAttempts: row.failedAttempts + 1 })
        .where(own(accountId, id))
        .run();
      return { attemptsLeft };
    },

    forget(accountId: string, id: string): void {
      database.delete(unlockKeys).where(own(accountId, id)).run();
    },

    forgetAll(accountId: string): void {
      database.delete(unlockKeys).where(eq(unlockKeys.accountId, accountId)).run();
    },
  };
}

export type UnlockKeyService = ReturnType<typeof createUnlockKeyService>;
