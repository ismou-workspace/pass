import type { UsageAnswer } from '@ismou-workspace/contracts';
import { eq, isNotNull, type SQL, sql } from 'drizzle-orm';
import type { PassDatabase } from '../../database/pass-database';
import { items, settings, vaultKeys, vaults } from './vault.entity';

/** What an account keeps in Pass: the length of its encrypted blobs, the trash included. */
export function createVaultUsage(database: PassDatabase) {
  const total = (length: SQL) => sql<number>`coalesce(sum(${length}), 0)`;

  return (accountId: string): UsageAnswer => {
    const ofItems = database
      .select({
        bytes: total(sql`length(${items.content})`),
        trashBytes: total(
          sql`case when ${isNotNull(items.trashedAt)} then length(${items.content}) else 0 end`,
        ),
      })
      .from(items)
      .where(eq(items.accountId, accountId))
      .get();
    const others = [
      database
        .select({ bytes: total(sql`length(${vaults.content})`) })
        .from(vaults)
        .where(eq(vaults.accountId, accountId))
        .get(),
      database
        .select({ bytes: total(sql`length(${settings.content})`) })
        .from(settings)
        .where(eq(settings.accountId, accountId))
        .get(),
      database
        .select({
          bytes: total(sql`length(${vaultKeys.byPassword}) + length(${vaultKeys.byRecovery})`),
        })
        .from(vaultKeys)
        .where(eq(vaultKeys.accountId, accountId))
        .get(),
    ];
    return {
      bytes: others.reduce((sum, row) => sum + (row?.bytes ?? 0), ofItems?.bytes ?? 0),
      trashBytes: ofItems?.trashBytes ?? 0,
    };
  };
}
