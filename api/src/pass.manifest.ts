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
  tint: 'lilac',
  goKey: 'p',
  settings: { scopes: ['account'], place: 'apps' },
  // No `search`: the server never searches what it cannot read.
  commands: [
    { id: 'new-login', icon: 'plus', path: '/?new=login' },
    { id: 'generate-password', icon: 'dice-five', path: '/generator' },
    { id: 'check-passwords', icon: 'shield-check', path: '/health' },
    { id: 'lock', icon: 'lock-simple', path: '/lock' },
  ],
  messages: {
    en: {
      commands: {
        'new-login': { label: 'New login', keywords: ['add', 'account', 'password'] },
        'generate-password': {
          label: 'Generate a password',
          keywords: ['generator', 'random', 'passphrase'],
        },
        'check-passwords': {
          label: 'Check my passwords',
          keywords: ['health', 'breach', 'weak', 'reused'],
        },
        lock: { label: 'Lock Pass', keywords: ['close', 'vault'] },
      },
    },
    fr: {
      commands: {
        'new-login': { label: 'Nouvel identifiant', keywords: ['ajouter', 'compte'] },
        'generate-password': {
          label: 'Créer un mot de passe',
          keywords: ['générateur', 'aléatoire', 'phrase secrète'],
        },
        'check-passwords': {
          label: 'Vérifier mes mots de passe',
          keywords: ['santé', 'fuite', 'faible', 'réutilisé'],
        },
        lock: { label: 'Verrouiller Pass', keywords: ['fermer', 'coffre'] },
      },
    },
  },
};
