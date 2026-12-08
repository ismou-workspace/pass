import { type Database, openDatabase } from '@ismou-workspace/server-kit';
import type { PassConfig } from '../pass.config';
import * as schema from './schema';

export type PassDatabase = Database<typeof schema>;

/** Opens the pass database and applies pending migrations. */
export function openPassDatabase(config: Pick<PassConfig, 'databasePath' | 'migrationsFolder'>) {
  return openDatabase({
    path: config.databasePath,
    schema,
    migrationsFolder: config.migrationsFolder,
  });
}
