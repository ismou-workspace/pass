import type { RequirePermissions } from '@ismou-workspace/app-server';
import {
  type Item,
  ItemBatchSchema,
  ItemDeletionSchema,
  ItemImportSchema,
  ItemInputSchema,
  ItemUpdateSchema,
  PASS_API_PATHS,
  RecordIdSchema,
  type Settings,
  SettingsInputSchema,
  type Vault,
  type VaultDeletion,
  VaultInputSchema,
  type VaultKey,
  VaultKeyInputSchema,
  VaultKeyUpdateSchema,
  VaultRestorationSchema,
  VaultUpdateSchema,
} from '@ismou-workspace/pass-contracts';
import { limitUploadSize, validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { z } from 'zod';
import type { VaultService } from './vault.service';

export interface VaultRoutesOptions {
  vaultService: VaultService;
  requirePermissions: RequirePermissions;
}

const KIB = 1024;
const MIB = 1024 * KIB;
const limit = (bytes: number) => limitUploadSize(bytes, 'This request is too large.');
/** One record: its encrypted blobs (`ENCRYPTED_MAX_LENGTH` each, two for the vault key). */
const limitRecord = limit(512 * KIB);
/** `ITEM_BATCH_MAX` items with their content. */
const limitBatch = limit(64 * MIB);
/** `IMPORT_MAX` ids and revisions. */
const limitDeletion = limit(MIB);
/** A vault's content, and `ITEMS_MAX` ids and revisions. */
const limitRestoration = limit(2 * MIB);
/** A large password export with its notes, without holding more than a small server can. */
const limitImport = limit(64 * MIB);

const VaultParamsSchema = z.object({ vaultId: RecordIdSchema });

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
    .post(
      PASS_API_PATHS.vaultKey,
      signedIn,
      limitRecord,
      validate('json', VaultKeyInputSchema),
      (context) => {
        const key = service.setUp(context.get('current').account.id, context.req.valid('json'));
        return context.json(key satisfies VaultKey, 201);
      },
    )
    .put(
      PASS_API_PATHS.vaultKey,
      signedIn,
      limitRecord,
      validate('json', VaultKeyUpdateSchema),
      (context) => {
        const key = service.updateVaultKey(
          context.get('current').account.id,
          context.req.valid('json'),
        );
        return context.json(key satisfies VaultKey);
      },
    )
    .delete(PASS_API_PATHS.vaultKey, signedIn, (context) => {
      service.deleteEverything(context.get('current').account.id);
      return context.body(null, 204);
    })
    .get(PASS_API_PATHS.vaults, signedIn, (context) =>
      context.json(service.listVaults(context.get('current').account.id) satisfies Vault[]),
    )
    .post(
      PASS_API_PATHS.vaults,
      signedIn,
      limitRecord,
      validate('json', VaultInputSchema),
      (context) => {
        const vault = service.createVault(
          context.get('current').account.id,
          context.req.valid('json'),
        );
        return context.json(vault satisfies Vault, 201);
      },
    )
    .put(
      PASS_API_PATHS.vault,
      signedIn,
      limitRecord,
      validate('json', VaultUpdateSchema),
      (context) => {
        const vault = service.updateVault(
          context.get('current').account.id,
          context.req.param('vaultId'),
          context.req.valid('json'),
        );
        return context.json(vault satisfies Vault);
      },
    )
    .delete(PASS_API_PATHS.vault, signedIn, (context) => {
      const deletion = service.deleteVault(
        context.get('current').account.id,
        context.req.param('vaultId'),
      );
      return context.json(deletion satisfies VaultDeletion);
    })
    .post(
      PASS_API_PATHS.vaultRestoration,
      signedIn,
      limitRestoration,
      validate('param', VaultParamsSchema),
      validate('json', VaultRestorationSchema),
      (context) => {
        const vault = service.restoreVault(
          context.get('current').account.id,
          context.req.valid('param').vaultId,
          context.req.valid('json'),
        );
        return context.json(vault satisfies Vault, 201);
      },
    )
    .get(PASS_API_PATHS.items, signedIn, (context) =>
      context.json(service.listItems(context.get('current').account.id) satisfies Item[]),
    )
    .post(
      PASS_API_PATHS.items,
      signedIn,
      limitRecord,
      validate('json', ItemInputSchema),
      (context) => {
        const [item] = service.createItems(context.get('current').account.id, [
          context.req.valid('json'),
        ]);
        return context.json(item satisfies Item | undefined, 201);
      },
    )
    .post(
      PASS_API_PATHS.itemsImport,
      signedIn,
      limitImport,
      validate('json', ItemImportSchema),
      (context) => {
        const items = service.createItems(
          context.get('current').account.id,
          context.req.valid('json').items,
        );
        return context.json(items satisfies Item[], 201);
      },
    )
    .post(
      PASS_API_PATHS.itemsBatch,
      signedIn,
      limitBatch,
      validate('json', ItemBatchSchema),
      (context) => {
        const items = service.updateItems(
          context.get('current').account.id,
          context.req.valid('json'),
        );
        return context.json(items satisfies Item[]);
      },
    )
    .post(
      PASS_API_PATHS.itemsDeletion,
      signedIn,
      limitDeletion,
      validate('json', ItemDeletionSchema),
      (context) => {
        service.deleteItems(context.get('current').account.id, context.req.valid('json'));
        return context.body(null, 204);
      },
    )
    .put(
      PASS_API_PATHS.item,
      signedIn,
      limitRecord,
      validate('json', ItemUpdateSchema),
      (context) => {
        const item = service.updateItem(
          context.get('current').account.id,
          context.req.param('itemId'),
          context.req.valid('json'),
        );
        return context.json(item satisfies Item);
      },
    )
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
    .put(
      PASS_API_PATHS.settings,
      signedIn,
      limitRecord,
      validate('json', SettingsInputSchema),
      (context) => {
        const settings = service.saveSettings(
          context.get('current').account.id,
          context.req.valid('json'),
        );
        return context.json(settings satisfies Settings);
      },
    );
}
