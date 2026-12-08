import type { AppManifestDeclaration } from '@ismou-workspace/contracts';

export const passManifest: AppManifestDeclaration = {
  id: 'pass',
  name: 'Pass',
  description:
    'Keep your passwords, codes and passkeys, end-to-end encrypted, and fill them in with its browser extension.',
  // Signing in needs the account (its email fills sign-ups). What Pass keeps is each account's
  // own and encrypted on the device: no entity, nothing for the other apps or the assistant.
  permissions: ['account:read'],
  types: [],
};
