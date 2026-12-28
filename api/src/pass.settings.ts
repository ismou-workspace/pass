import type { SettingsDefinition, SettingsPageDefinition } from '@ismou-workspace/app-server';
import type { Locale, SettingsEntry } from '@ismou-workspace/contracts';

/*
 * Pass' settings in Ismou's Settings: its own page, framed. The server knows nothing of what a
 * vault holds or how it is locked, so it says nothing that depends on the account.
 */

/** Pass' pages in the frame, as Settings names them. */
const PAGES = ['main', 'extension', 'phone', 'never-saved'] as const;
type Page = (typeof PAGES)[number];

/** What the bar finds, with the page holding it. */
const ENTRIES = [
  { id: 'master-password', page: 'main' },
  { id: 'recovery-key', page: 'main' },
  { id: 'pin', page: 'main' },
  { id: 'auto-lock', page: 'main' },
  { id: 'extension', page: 'extension' },
  { id: 'phone', page: 'phone' },
  { id: 'never-saved', page: 'never-saved' },
  { id: 'import', page: 'main' },
  { id: 'export', page: 'main' },
  { id: 'delete', page: 'main' },
] as const satisfies readonly { id: string; page: Page }[];

interface Words {
  summary: string;
  fallback: string;
  titles: Record<Page, string>;
  entries: Record<(typeof ENTRIES)[number]['id'], string>;
}

const WORDS: Record<Locale, Words> = {
  en: {
    summary: 'Locking, autofill and your data',
    fallback: 'Open Pass’s settings',
    titles: {
      main: 'Pass',
      extension: 'Browser extension',
      phone: 'Pass on your phone',
      'never-saved': 'Never saved',
    },
    entries: {
      'master-password': 'Master password',
      'recovery-key': 'Create a new recovery key',
      pin: 'Unlock with a PIN',
      'auto-lock': 'Lock automatically',
      extension: 'In your browser',
      phone: 'On your phone',
      'never-saved': 'Never saved',
      import: 'Import',
      export: 'Export',
      delete: 'Delete all Pass data',
    },
  },
  fr: {
    summary: 'Verrouillage, remplissage et vos données',
    fallback: 'Ouvrir les réglages de Pass',
    titles: {
      main: 'Pass',
      extension: 'Extension du navigateur',
      phone: 'Pass sur votre téléphone',
      'never-saved': 'Jamais enregistrés',
    },
    entries: {
      'master-password': 'Mot de passe principal',
      'recovery-key': 'Créer une nouvelle clé de récupération',
      pin: 'Déverrouiller avec un code PIN',
      'auto-lock': 'Verrouiller automatiquement',
      extension: 'Dans votre navigateur',
      phone: 'Sur votre téléphone',
      'never-saved': 'Jamais enregistrés',
      import: 'Importer',
      export: 'Exporter',
      delete: 'Supprimer toutes les données de Pass',
    },
  },
};

const under = (root: string, page: Page) => (page === 'main' ? root : `${root}/${page}`);

const framed = (page: Page): SettingsPageDefinition => ({
  page: ({ locale }) => {
    const words = WORDS[locale];
    return {
      title: words.titles[page],
      blocks: [
        {
          block: 'custom',
          id: 'pass',
          path: under('/settings/frame', page),
          title: words.titles[page],
          fallback: { label: words.fallback, path: under('/settings', page) },
        },
      ],
    };
  },
});

/** The account's settings of Pass (scope `account`). */
export const passSettings: SettingsDefinition = {
  overview: ({ locale }) => ({
    summary: WORDS[locale].summary,
    entries: ENTRIES.map(
      ({ id, page }): SettingsEntry => ({ label: WORDS[locale].entries[id], page, field: id }),
    ),
  }),
  pages: Object.fromEntries(PAGES.map((page) => [page, framed(page)])),
};
