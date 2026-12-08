import type { DecryptedItem, DecryptedVault } from '@ismou-workspace/pass-contracts/vault';
import Papa from 'papaparse';

/** Pass' own export: every vault and its items (the trash left out), to import back. */
export function toPassJson(
  vaults: readonly DecryptedVault[],
  items: readonly DecryptedItem[],
  vaultIdOf: (item: DecryptedItem) => string | undefined,
  now = new Date(),
): string {
  const live = items.filter((item) => item.trashedAt === null);
  return JSON.stringify(
    {
      format: 'ismou-pass',
      version: 1,
      exportedAt: now.toISOString(),
      vaults: vaults.map((vault) => ({
        name: vault.content.name,
        color: vault.content.color,
        items: live.filter((item) => vaultIdOf(item) === vault.id).map((item) => item.content),
      })),
    },
    null,
    2,
  );
}

/** The logins as a spreadsheet most managers read (Chrome's columns, and a few more). */
export function toCsv(items: readonly DecryptedItem[]): string {
  const rows = items.flatMap((item) => {
    const content = item.content;
    if (item.trashedAt !== null || content.type !== 'login') return [];
    return [
      {
        name: content.title,
        url: content.urls[0] ?? '',
        username: content.username || content.email,
        email: content.email,
        password: content.password,
        totp: content.totp,
        note: content.note,
      },
    ];
  });
  return Papa.unparse(rows, {
    columns: ['name', 'url', 'username', 'email', 'password', 'totp', 'note'],
  });
}
