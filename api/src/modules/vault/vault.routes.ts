import type { RequirePermissions } from '@ismou-workspace/app-server';
import {
  type Item,
  ItemImportSchema,
  ItemInputSchema,
  ItemUpdateSchema,
  PASS_API_PATHS,
  type Settings,
  SettingsInputSchema,
  type Vault,
  VaultInputSchema,
  type VaultKey,
  VaultKeyInputSchema,
  VaultKeyUpdateSchema,
  VaultUpdateSchema,
} from '@ismou-workspace/pass-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { VaultService } from './vault.service';

export interface VaultRoutesOptions {
  vaultService: VaultService;
  requirePermissions: RequirePermissions;
}

/**
 * The session's account's vault (`PASS_API_PATHS`): signed in is enough, each account reaching
 * its own rows only. Browsers and the extension (a native session's Bearer token) alike.
 */
export function createVaultRoutes({
  vaultService: service,
  requirePermissions,
}: VaultRoutesOptions) {
  const signedIn = requirePermissions();

  return new Hono()
    .get(PASS_API_PATHS.vaultKey, signedIn, (context) =>
      context.json(service.vaultKey(context.get('current').account.id) satisfies VaultKey),
    )
    .post(PASS_API_PATHS.vaultKey, signedIn, validate('json', VaultKeyInputSchema), (context) => {
      const key = service.setUp(context.get('current').account.id, context.req.valid('json'));
      return context.json(key satisfies VaultKey, 201);
    })
    .put(PASS_API_PATHS.vaultKey, signedIn, validate('json', VaultKeyUpdateSchema), (context) => {
      const key = service.updateVaultKey(
        context.get('current').account.id,
        context.req.valid('json'),
      );
      return context.json(key satisfies VaultKey);
    })
    .delete(PASS_API_PATHS.vaultKey, signedIn, (context) => {
      service.deleteEverything(context.get('current').account.id);
      return context.body(null, 204);
    })
    .get(PASS_API_PATHS.vaults, signedIn, (context) =>
      context.json(service.listVaults(context.get('current').account.id) satisfies Vault[]),
    )
    .post(PASS_API_PATHS.vaults, signedIn, validate('json', VaultInputSchema), (context) => {
      const vault = service.createVault(
        context.get('current').account.id,
        context.req.valid('json'),
      );
      return context.json(vault satisfies Vault, 201);
    })
    .put(PASS_API_PATHS.vault, signedIn, validate('json', VaultUpdateSchema), (context) => {
      const vault = service.updateVault(
        context.get('current').account.id,
        context.req.param('vaultId'),
        context.req.valid('json'),
      );
      return context.json(vault satisfies Vault);
    })
    .delete(PASS_API_PATHS.vault, signedIn, (context) => {
      service.deleteVault(context.get('current').account.id, context.req.param('vaultId'));
      return context.body(null, 204);
    })
    .get(PASS_API_PATHS.items, signedIn, (context) =>
      context.json(service.listItems(context.get('current').account.id) satisfies Item[]),
    )
    .post(PASS_API_PATHS.items, signedIn, validate('json', ItemInputSchema), (context) => {
      const [item] = service.createItems(context.get('current').account.id, [
        context.req.valid('json'),
      ]);
      return context.json(item satisfies Item | undefined, 201);
    })
    .post(PASS_API_PATHS.itemsImport, signedIn, validate('json', ItemImportSchema), (context) => {
      const items = service.createItems(
        context.get('current').account.id,
        context.req.valid('json').items,
      );
      return context.json(items satisfies Item[], 201);
    })
    .put(PASS_API_PATHS.item, signedIn, validate('json', ItemUpdateSchema), (context) => {
      const item = service.updateItem(
        context.get('current').account.id,
        context.req.param('itemId'),
        context.req.valid('json'),
      );
      return context.json(item satisfies Item);
    })
    .delete(PASS_API_PATHS.item, signedIn, (context) => {
      service.deleteItem(context.get('current').account.id, context.req.param('itemId'));
      return context.body(null, 204);
    })
    .delete(PASS_API_PATHS.trash, signedIn, (context) => {
      service.emptyTrash(context.get('current').account.id);
      return context.body(null, 204);
    })
    .get(PASS_API_PATHS.settings, signedIn, (context) =>
      context.json(service.settings(context.get('current').account.id) satisfies Settings),
    )
    .put(PASS_API_PATHS.settings, signedIn, validate('json', SettingsInputSchema), (context) => {
      const settings = service.saveSettings(
        context.get('current').account.id,
        context.req.valid('json'),
      );
      return context.json(settings satisfies Settings);
    });
}
