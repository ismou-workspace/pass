import type { ItemRevision } from '@ismou-workspace/pass-contracts';
import {
  changeItemRecords,
  deleteItems,
  importItemRecords,
} from '@ismou-workspace/pass-contracts/client';
import type { DecryptedItem, ItemContentInput } from '@ismou-workspace/pass-contracts/vault';
import { type ImportPlan, planImport } from './import-plan';

/** Items go in groups of this many: each is written whole or not at all. */
export const IMPORT_GROUP = 100;

/** What an import did so far, kept across tries: what undoing it takes back. */
export interface ImportJournal {
  created: ItemRevision[];
  /** Logins given passkeys: as they were, and as they became. */
  changed: { before: DecryptedItem; after: DecryptedItem }[];
}

export const newJournal = (): ImportJournal => ({ created: [], changed: [] });

export const planSize = (plan: ImportPlan) => plan.create.length + plan.passkeys.length;

/**
 * Carries a plan out, writing down what it does. Stopped part way, it throws: planned again
 * against the vault as it then is, what is in already is left alone.
 */
export async function runImport({
  key,
  vaultId,
  plan,
  journal,
  onProgress,
}: {
  key: CryptoKey;
  vaultId: string;
  plan: ImportPlan;
  journal: ImportJournal;
  onProgress: (done: number) => void;
}): Promise<void> {
  let done = 0;
  for (let start = 0; start < plan.create.length; start += IMPORT_GROUP) {
    const group = plan.create.slice(start, start + IMPORT_GROUP);
    journal.created.push(...(await importItemRecords(key, vaultId, group)));
    done += group.length;
    onProgress(done);
  }
  for (let start = 0; start < plan.passkeys.length; start += IMPORT_GROUP) {
    const group = plan.passkeys.slice(start, start + IMPORT_GROUP);
    const after = await changeItemRecords(
      key,
      group.map(({ item, added }) => ({
        item,
        change: {
          content: {
            ...item.content,
            ...(item.content.type === 'login' && {
              passkeys: [...item.content.passkeys, ...added],
            }),
          },
        },
      })),
    );
    for (const item of after) {
      const before = group.find((entry) => entry.item.id === item.id)?.item;
      if (before) journal.changed.push({ before, after: item });
    }
    done += group.length;
    onProgress(done);
  }
}

/** Takes an import back: what it made is deleted, what it changed is as it was. */
export async function undoImport(key: CryptoKey, journal: ImportJournal): Promise<void> {
  for (let start = 0; start < journal.created.length; start += IMPORT_GROUP) {
    await deleteItems({ items: journal.created.slice(start, start + IMPORT_GROUP) });
  }
  if (journal.changed.length > 0) {
    await changeItemRecords(
      key,
      journal.changed.map(({ before, after }) => ({
        item: after,
        change: { content: before.content },
      })),
    );
  }
}

export const planContents = (
  contents: readonly ItemContentInput[],
  items: readonly DecryptedItem[],
  types: ReadonlySet<string>,
) =>
  planImport(
    contents.filter((content) => types.has(content.type ?? 'login')),
    items,
  );
