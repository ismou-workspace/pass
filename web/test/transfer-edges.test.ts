import { emptyItemContent } from '@ismou-workspace/pass-contracts/vault';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { toCsv } from '../src/features/transfer/exporters';
import { parseImport, UnreadableImportError } from '../src/features/transfer/importers';

const bytes = (text: string) => new TextEncoder().encode(text);

describe('files that are no export', () => {
  it('refuse broken JSON, JSON of no manager, a broken zip, and a zip without JSON', () => {
    for (const [name, data] of [
      ['a.json', bytes('{"items": [')],
      ['a.json', bytes('{"hello": "world"}')],
      ['a.zip', bytes('not a zip at all')],
      ['a.zip', zipSync({ 'readme.txt': strToU8('hi') })],
    ] as const) {
      expect(() => parseImport(name, data), name).toThrow(UnreadableImportError);
    }
  });

  it('reads JSON whatever the file is called', () => {
    const file = JSON.stringify({ items: [{ type: 2, name: 'Wifi', notes: 'x' }] });
    expect(parseImport('export.txt', bytes(file)).format).toBe('bitwardenJson');
  });
});

describe('a CSV through export and import', () => {
  const login = {
    ...emptyItemContent('login'),
    title: 'Bank, "main" branch',
    username: 'adà',
    password: 'p,a"s\ns',
    urls: ['https://bank.example'],
    note: 'line 1\nline 2',
  };
  const item = {
    id: 'i',
    vaultId: 'v',
    revision: 0,
    trashedAt: null,
    createdAt: '',
    updatedAt: '',
    content: login,
  };

  it('keeps commas, quotes, newlines and accents', () => {
    const [back] = parseImport('x.csv', bytes(toCsv([item]))).items;
    expect(back).toMatchObject({
      title: login.title,
      username: login.username,
      password: login.password,
      note: login.note,
    });
  });
});
