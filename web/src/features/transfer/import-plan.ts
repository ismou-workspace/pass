import {
  type DecryptedItem,
  type ItemContent,
  type ItemContentInput,
  ItemContentSchema,
  type Passkey,
} from '@ismou-workspace/pass-contracts/vault';

/** What an import does: new items, and passkeys added to logins Pass already has. */
export interface ImportPlan {
  create: ItemContentInput[];
  /** Logins already in Pass that the file brings passkeys for. */
  passkeys: { item: DecryptedItem; added: Passkey[] }[];
  /** Items of the file already in Pass, as they are. */
  existing: number;
}

/**
 * What says two items are the same, whatever the file: every value but those an import makes up
 * (field ids) or that grow on their own (passkeys, previous passwords, favorite).
 */
function sameness(content: ItemContent): string {
  const {
    favorite: _favorite,
    lastUsedAt: _lastUsedAt,
    fields,
    ...rest
  } = content as ItemContent & { passkeys?: unknown; passwordHistory?: unknown };
  const comparable: Record<string, unknown> = {
    ...rest,
    fields: fields.map(({ kind, label, value }) => [kind, label, value]),
  };
  delete comparable.passkeys;
  delete comparable.passwordHistory;
  return JSON.stringify(
    Object.keys(comparable)
      .sort()
      .map((key) => [key, comparable[key]]),
  );
}

/**
 * Plans an import against the vault: an item Pass already has (not in the trash) isn't made
 * twice, and the passkeys the file has for it that it lacks are added (an export made again,
 * now with its passkeys).
 */
export function planImport(
  incoming: readonly ItemContentInput[],
  items: readonly DecryptedItem[],
): ImportPlan {
  const kept = new Map<string, DecryptedItem>();
  for (const item of items) {
    if (item.trashedAt === null) kept.set(sameness(item.content), item);
  }
  const plan: ImportPlan = { create: [], passkeys: [], existing: 0 };
  const seen = new Set<string>();
  for (const input of incoming) {
    const content = ItemContentSchema.parse(input);
    const key = sameness(content);
    const item = kept.get(key);
    if (!item) {
      // The same item twice in the file: made once.
      if (!seen.has(key)) plan.create.push(input);
      seen.add(key);
      continue;
    }
    plan.existing += 1;
    if (item.content.type !== 'login' || content.type !== 'login') continue;
    const known = new Set(item.content.passkeys.map((passkey) => passkey.credentialId));
    const added = content.passkeys.filter((passkey) => !known.has(passkey.credentialId));
    if (added.length > 0) plan.passkeys.push({ item, added });
  }
  return plan;
}
