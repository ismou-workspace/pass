import { createPlatform, type PlatformConfig } from '@ismou-workspace/app-server';
import { createApiApp, type Logger } from '@ismou-workspace/server-kit';
import { appFaviconSvg } from '@ismou-workspace/ui/brand';
import type { PassDatabase } from './database/pass-database';
import { createMaintenance } from './modules/maintenance/maintenance';
import { createSiteIconRoutes } from './modules/site-icons/site-icon.routes';
import { createSiteIconService, type FetchPublic } from './modules/site-icons/site-icon.service';
import { createUnlockKeyRoutes } from './modules/unlock-keys/unlock-key.routes';
import { createUnlockKeyService } from './modules/unlock-keys/unlock-key.service';
import { createVaultRepository } from './modules/vault/vault.repository';
import { createVaultRoutes } from './modules/vault/vault.routes';
import { createVaultService } from './modules/vault/vault.service';
import type { PassConfig } from './pass.config';
import { passManifest } from './pass.manifest';

export interface PassAppOptions {
  database: PassDatabase;
  config: PassConfig;
  /** Logs every request and platform failures. Without one (tests), nothing is logged. */
  logger?: Logger;
  /** Outbound HTTP to the core (tests). Defaults to the global `fetch`. */
  fetch?: typeof globalThis.fetch;
  /** The clock (tests). */
  now?: () => Date;
  /** How sites' icons are fetched (tests): from the public web. */
  fetchPublic?: FetchPublic;
}

/** What `@ismou-workspace/app-server` needs to know about Pass. */
export function passPlatformConfig(
  config: PassConfig,
  fetch?: typeof globalThis.fetch,
): PlatformConfig {
  return {
    appUrl: config.publicUrl,
    coreUrl: config.coreUrl,
    coreInternalUrl: config.coreInternalUrl,
    manifest: passManifest,
    icon: appFaviconSvg('pass'),
    fetch,
  };
}

/**
 * Composition root of the Pass API: each account's vault, encrypted on its devices (its web
 * client, its browser extension through native sessions), kept here without being read.
 */
export function createPassApp({
  database,
  config,
  logger,
  fetch,
  now,
  fetchPublic,
}: PassAppOptions) {
  const platform = createPlatform({
    database,
    config: passPlatformConfig(config, fetch),
    logger,
    onAccountDeleted: async (accountId) => vaultService.deleteForAccount(accountId),
  });
  const unlockKeyService = createUnlockKeyService({ database, now });
  const vaultService = createVaultService({
    vaults: createVaultRepository(database),
    changes: platform.changes,
    forgetPins: (accountId) => unlockKeyService.forgetAll(accountId),
    now,
  });
  const maintenance = createMaintenance({ vaultService, logger });
  const siteIconService = createSiteIconService({ fetchPublic, logger });

  const app = createApiApp({
    publicUrl: config.publicUrl,
    routes: [
      platform.routes,
      createVaultRoutes({ vaultService, requirePermissions: platform.requirePermissions }),
      createUnlockKeyRoutes({ unlockKeyService, requirePermissions: platform.requirePermissions }),
      createSiteIconRoutes({ siteIconService, requirePermissions: platform.requirePermissions }),
    ],
    webClient: config.webRoot
      ? { root: config.webRoot, serverPrefixes: ['/api/', '/.well-known/'] }
      : undefined,
    logger,
  });

  return {
    app,
    vaultService,
    /** Starts the background work (emptying the trashes). */
    start: maintenance.start,
    stop: maintenance.stop,
  };
}

export type PassApp = ReturnType<typeof createPassApp>;
