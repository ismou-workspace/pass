import type { LiveTopic } from '@ismou-workspace/contracts';
import { z } from 'zod';

/*
 * Contract between Pass' clients (its web client, its browser extension) and its API. The server
 * keeps what the clients encrypted (`Encrypted`) and never reads it: what it can see is listed
 * here, field by field.
 */

/** Route patterns of the Pass API. */
export const PASS_API_PATHS = {
  /**
   * GET → `VaultKey` (404 before the vault is set up); POST `VaultKeyInput` → 201 `VaultKey` (409
   * once set up); PUT `VaultKeyUpdate` → `VaultKey` (a new master password or recovery key; 409
   * when the revision read is no longer the stored one); DELETE → 204: deletes the whole vault
   * (keys, vaults, items, settings, PINs), to start over.
   */
  vaultKey: '/api/vault-key',
  /** GET → `Vault[]`; POST `VaultInput` → 201 `Vault`. */
  vaults: '/api/vaults',
  /**
   * PUT `VaultUpdate` → `Vault`; DELETE → `VaultDeletion`: the vault goes, its items to the trash.
   */
  vault: '/api/vaults/:vaultId',
  /** POST `VaultRestoration` → 201 `Vault`: undoes a vault's deletion. */
  vaultRestoration: '/api/vaults/:vaultId/restoration',
  /** GET → `Item[]`, every item of the account, the trash included; POST `ItemInput` → 201 `Item`. */
  items: '/api/items',
  /** POST `ItemImport` → 201 `Item[]`: many items at once (an import). */
  itemsImport: '/api/items/import',
  /** POST `ItemBatch` → `Item[]`: many items changed at once. */
  itemsBatch: '/api/items/batch',
  /** POST `ItemDeletion` → 204: many items deleted for good. */
  itemsDeletion: '/api/items/deletion',
  /** PUT `ItemUpdate` → `Item`; DELETE → 204, for good. */
  item: '/api/items/:itemId',
  /** DELETE → 204: deletes every item of the trash, for good. */
  trash: '/api/trash',
  /** GET → `Settings`; PUT `SettingsInput` → `Settings`. */
  settings: '/api/settings',
  /**
   * POST `UnlockKeyInput` → 201 `UnlockKeySecret`: a device sets a PIN; DELETE → 204: forgets
   * every device's PIN.
   */
  unlockKeys: '/api/unlock-keys',
  /** DELETE → 204: forgets one device's PIN. */
  unlockKey: '/api/unlock-keys/:unlockKeyId',
  /**
   * GET → the icon of a site (`login.example.com`), a picture (never SVG), or 404 when it has
   * none. Pass' server fetches it, so the site never sees who asked; it learns the site's name.
   */
  siteIcon: '/api/site-icons/:host',
  /**
   * POST `UnlockKeyAttempt` → `UnlockKeySecret` when the PIN's verifier is right; 403 when it is
   * wrong; 404 once forgotten (after `UNLOCK_KEY_MAX_ATTEMPTS` wrong ones).
   */
  unlockKeySecret: '/api/unlock-keys/:unlockKeyId/secret',
  /** GET → `ExtensionBuilds`: the browser extension this server's release holds. */
  extensionBuilds: '/api/extension-builds',
  /** GET → the file of a build. */
  extensionBuild: '/api/extension-builds/:file',
} as const;

/**
 * The topics of Pass' live updates: the server reports them on every write, and they are the
 * roots of the clients' query keys.
 */
export const PASS_TOPICS = {
  /** The account's keys (`VaultKey`): set up, a new master password, deleted. */
  vaultKey: 'vault-key',
  vaults: 'vaults',
  items: 'items',
  settings: 'settings',
} as const satisfies Record<string, LiveTopic>;

/** How long a blob may be: an item, its note and passkeys included. */
export const ENCRYPTED_MAX_LENGTH = 200_000;
export const ITEMS_MAX = 20_000;
export const VAULTS_MAX = 100;
export const IMPORT_MAX = 5_000;
/** Most items one `ItemBatch` changes. */
export const ITEM_BATCH_MAX = 500;
/** Wrong PINs a device gets before its PIN is forgotten (the master password unlocks then). */
export const UNLOCK_KEY_MAX_ATTEMPTS = 5;
export const UNLOCK_KEYS_MAX = 20;
/** How long items stay in the trash before the server deletes them. */
export const TRASH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const Base64UrlSchema = z.string().regex(/^[A-Za-z0-9_-]*$/);

/**
 * Something a client encrypted (AES-256-GCM): `v1.<IV>.<ciphertext and tag>`, base64url. The
 * server stores it as it is.
 */
export const EncryptedSchema = z
  .string()
  .max(ENCRYPTED_MAX_LENGTH)
  .regex(/^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$/, 'Expected an encrypted value');

export type Encrypted = z.infer<typeof EncryptedSchema>;

export const RevisionSchema = z.number().int().min(0);

/**
 * How a master password becomes a key: Argon2id, with what it costs. Clients refuse anything
 * cheaper than `KDF_MINIMUM` (a server can't weaken it).
 */
export const KdfSchema = z.object({
  algorithm: z.literal('argon2id'),
  /** Memory, in KiB. */
  memoryKiB: z
    .number()
    .int()
    .min(1)
    .max(4 * 1024 * 1024),
  iterations: z.number().int().min(1).max(100),
  parallelism: z.number().int().min(1).max(16),
});

export type Kdf = z.infer<typeof KdfSchema>;

const KeyWrapsSchema = z.object({
  kdf: KdfSchema,
  /** The master password's salt: 16 random bytes, base64url. */
  salt: Base64UrlSchema.length(22),
  /** The vault key, encrypted with the key the master password derives. */
  byPassword: EncryptedSchema,
  /** The vault key, encrypted with the recovery key. */
  byRecovery: EncryptedSchema,
});

export const VaultKeyInputSchema = KeyWrapsSchema;
export type VaultKeyInput = z.infer<typeof VaultKeyInputSchema>;

export const VaultKeyUpdateSchema = KeyWrapsSchema.extend({ revision: RevisionSchema });
export type VaultKeyUpdate = z.infer<typeof VaultKeyUpdateSchema>;

/** The account's vault key, as stored: wrapped twice, never in the clear. */
export const VaultKeySchema = KeyWrapsSchema.extend({
  revision: RevisionSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type VaultKey = z.infer<typeof VaultKeySchema>;

/** Ids are chosen by the client: each blob is bound to its id before it is sent. */
export const RecordIdSchema = z.uuid();

/** A vault: a group of items, its name and colour encrypted. */
export const VaultSchema = z.object({
  id: RecordIdSchema,
  content: EncryptedSchema,
  revision: RevisionSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type Vault = z.infer<typeof VaultSchema>;

export const VaultInputSchema = z.object({ id: RecordIdSchema, content: EncryptedSchema });
export type VaultInput = z.infer<typeof VaultInputSchema>;

export const VaultUpdateSchema = z.object({ content: EncryptedSchema, revision: RevisionSchema });
export type VaultUpdate = z.infer<typeof VaultUpdateSchema>;

/**
 * An item (a login, a card, an identity, a note): everything it holds is encrypted, but its vault
 * and when it was put in the trash (the server empties the trash).
 */
export const ItemSchema = z.object({
  id: RecordIdSchema,
  vaultId: RecordIdSchema,
  content: EncryptedSchema,
  revision: RevisionSchema,
  trashedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type Item = z.infer<typeof ItemSchema>;

export const ItemInputSchema = z.object({
  id: RecordIdSchema,
  vaultId: RecordIdSchema,
  content: EncryptedSchema,
});

export type ItemInput = z.infer<typeof ItemInputSchema>;

export const ItemImportSchema = z.object({
  items: z.array(ItemInputSchema).min(1).max(IMPORT_MAX),
});
export type ItemImport = z.infer<typeof ItemImportSchema>;

/** What changes: its content, its vault, whether it is in the trash. */
export const ItemUpdateSchema = z.object({
  revision: RevisionSchema,
  content: EncryptedSchema.optional(),
  vaultId: RecordIdSchema.optional(),
  trashed: z.boolean().optional(),
});

export type ItemUpdate = z.infer<typeof ItemUpdateSchema>;

/** The account's settings, encrypted; `content: null` before any was saved. */
export const SettingsSchema = z.object({
  content: EncryptedSchema.nullable(),
  revision: RevisionSchema,
});

export type Settings = z.infer<typeof SettingsSchema>;

export const SettingsInputSchema = z.object({ content: EncryptedSchema, revision: RevisionSchema });
export type SettingsInput = z.infer<typeof SettingsInputSchema>;

/**
 * Unlocking with a PIN. The device keeps the vault key encrypted with a key made of its PIN and
 * of a secret the server keeps; the server gives the secret only to whoever proves the PIN (its
 * verifier, derived from it) and forgets it after a few wrong tries. Neither side alone can
 * decrypt: the server never sees the device's blob, the device can't try PINs without the server.
 */
const VerifierSchema = Base64UrlSchema.length(43);

export const UnlockKeyInputSchema = z.object({ verifier: VerifierSchema });
export type UnlockKeyInput = z.infer<typeof UnlockKeyInputSchema>;

export const UnlockKeyAttemptSchema = z.object({ verifier: VerifierSchema });
export type UnlockKeyAttempt = z.infer<typeof UnlockKeyAttemptSchema>;

export const UnlockKeySecretSchema = z.object({
  id: RecordIdSchema,
  /** 32 random bytes, base64url. */
  secret: Base64UrlSchema.length(43),
});

export type UnlockKeySecret = z.infer<typeof UnlockKeySecretSchema>;

/** Many items changed at once: all of them, or none. */
export const ItemBatchSchema = z.object({
  items: z
    .array(ItemUpdateSchema.extend({ id: RecordIdSchema }))
    .min(1)
    .max(ITEM_BATCH_MAX),
});
export type ItemBatch = z.infer<typeof ItemBatchSchema>;

const ItemRevisionSchema = z.object({ id: RecordIdSchema, revision: RevisionSchema });
export type ItemRevision = z.infer<typeof ItemRevisionSchema>;

/** Deleted for good: items of the trash, or an import being undone. */
export const ItemDeletionSchema = z.object({
  items: z.array(ItemRevisionSchema).min(1).max(IMPORT_MAX),
});
export type ItemDeletion = z.infer<typeof ItemDeletionSchema>;

/** What deleting a vault put in the trash. */
export const VaultDeletionSchema = z.object({ items: z.array(ItemRevisionSchema) });
export type VaultDeletion = z.infer<typeof VaultDeletionSchema>;

/** The undoing of it: the vault under its former id, and those items out of the trash. */
export const VaultRestorationSchema = z.object({
  content: EncryptedSchema,
  items: z.array(ItemRevisionSchema).max(ITEMS_MAX),
});
export type VaultRestoration = z.infer<typeof VaultRestorationSchema>;

/** The body of the 403 a wrong PIN gets. */
export const PinRefusalSchema = z.object({
  error: z.object({ message: z.string() }),
  attemptsLeft: z.number().int().min(1).max(UNLOCK_KEY_MAX_ATTEMPTS),
});
export type PinRefusal = z.infer<typeof PinRefusalSchema>;

export const EXTENSION_BROWSERS = ['chrome', 'firefox'] as const;
export const ExtensionBuildsSchema = z.object({
  version: z.string(),
  /** Only the builds the release holds. */
  builds: z.array(z.object({ browser: z.enum(EXTENSION_BROWSERS), file: z.string() })),
});
export type ExtensionBuilds = z.infer<typeof ExtensionBuildsSchema>;
