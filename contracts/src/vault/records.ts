import { z } from 'zod';
import { GeneratorOptionsSchema } from './generator.ts';
import { VaultColorSchema } from './items.ts';

/*
 * What a vault and the settings hold: `.loose()` like the items, so a key a newer client wrote is
 * kept when this one saves them.
 */

const BreachedSchema = z.object({
  itemId: z.uuid(),
  count: z.number().int().min(1),
  /** `passwordFingerprint` of the password found: the result holds while it is the item's. */
  fingerprint: z.string().length(22),
});

/** The last check against known breaches. */
const HealthCheckSchema = z
  .object({ checkedAt: z.iso.datetime(), breached: z.array(BreachedSchema).max(1_000) })
  .loose();

export type HealthCheck = z.infer<typeof HealthCheckSchema>;

/** What a vault holds, once decrypted. */
export const VaultContentSchema = z
  .object({
    name: z.string().trim().min(1).max(100).catch('Vault'),
    color: VaultColorSchema.catch('lilac'),
  })
  .loose();

export type VaultContent = z.infer<typeof VaultContentSchema>;

/** A decrypted vault, with what the server knows of it. */
export interface DecryptedVault {
  id: string;
  revision: number;
  createdAt: string;
  content: VaultContent;
}

export const GENERATOR_HISTORY_MAX = 20;

/** A password Pass generated and that was used (filled in, copied): never lost. */
export const GeneratedPasswordSchema = z
  .object({
    password: z.string().max(1_000),
    createdAt: z.iso.datetime(),
    /** Where it was filled in, if it was. */
    site: z.string().max(500).default(''),
  })
  .loose();

export type GeneratedPassword = z.infer<typeof GeneratedPasswordSchema>;

/** The account's settings, once decrypted: every device's. */
export const SettingsContentSchema = z
  .object({
    /** The email sign-ups fill in; empty: the account's own. */
    signUpEmail: z.string().max(500).default(''),
    /** Sites (host names) where Pass never offers to save a login. */
    neverSave: z.array(z.string().max(253)).max(1_000).default([]),
    generator: GeneratorOptionsSchema.default(GeneratorOptionsSchema.parse({})),
    generatorHistory: z.array(GeneratedPasswordSchema).max(GENERATOR_HISTORY_MAX).default([]),
    /**
     * Logins show their site's icon, which Pass' server fetches: it then knows the names of the
     * sites (never anything else of the items).
     */
    siteIcons: z.boolean().default(true),
    health: HealthCheckSchema.optional().catch(undefined),
    /** When the recovery key opened the vault, until a new key is made. */
    recoveryKeyUsedAt: z.iso.datetime().optional().catch(undefined),
    /** Android apps where Pass never offers to save (package names). */
    neverSaveApps: z.array(z.string().max(255)).max(1_000).default([]),
  })
  .loose();

export type SettingsContent = z.infer<typeof SettingsContentSchema>;

export const DEFAULT_SETTINGS: SettingsContent = SettingsContentSchema.parse({});

/** The settings with a generated password remembered (newest first). */
export function rememberGenerated(
  settings: SettingsContent,
  password: string,
  site = '',
  now = new Date(),
): SettingsContent {
  if (settings.generatorHistory.some((entry) => entry.password === password)) return settings;
  return {
    ...settings,
    generatorHistory: [
      { password, site, createdAt: now.toISOString() },
      ...settings.generatorHistory,
    ].slice(0, GENERATOR_HISTORY_MAX),
  };
}
