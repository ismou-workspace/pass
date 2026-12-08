import type { Logger } from '@ismou-workspace/server-kit';
import type { VaultService } from '../vault/vault.service';

/** How often the trashes are emptied of what stayed there too long. */
export const MAINTENANCE_INTERVAL_MS = 6 * 60 * 60 * 1000;

export interface MaintenanceOptions {
  vaultService: VaultService;
  logger?: Logger;
}

/** The server's own work: emptying the trashes of what they kept longer than 30 days. */
export function createMaintenance({ vaultService, logger }: MaintenanceOptions) {
  let timer: ReturnType<typeof setInterval> | undefined;

  function run(): void {
    try {
      const purged = vaultService.purgeTrashes();
      if (purged > 0) logger?.info({ purged }, 'Emptied the trashes');
    } catch (error) {
      logger?.error({ err: error }, 'Emptying the trashes failed');
    }
  }

  return {
    start(): void {
      run();
      timer = setInterval(run, MAINTENANCE_INTERVAL_MS);
      timer.unref();
    },
    stop(): void {
      clearInterval(timer);
    },
  };
}
