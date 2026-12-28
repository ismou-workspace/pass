import { platformTables } from '@ismou-workspace/app-server';

/* Every table of the pass app. Import as a namespace: `import * as schema`. */

export const { appKeys, appSessions, appSignInAttempts } = platformTables;
export { unlockKeys } from '../modules/unlock-keys/unlock-key.entity';
export { items, settings, vaultKeys, vaults } from '../modules/vault/vault.entity';
