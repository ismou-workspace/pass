import type { ItemContentInput } from '@ismou-workspace/pass-contracts/vault';
import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { toPassJson } from '../src/features/transfer/exporters';
import { planImport } from '../src/features/transfer/import-plan';
import { parseImport } from '../src/features/transfer/importers';
import { newJournal, planSize, runImport, undoImport } from '../src/features/transfer/use-import';
import { login, renderPassApp } from './support/pass-app';

const contents = (count: number): ItemContentInput[] =>
  Array.from({ length: count }, (_, index) => login(`Site${index}`));

describe('writing an import', () => {
  it('stops in the third group, resumes without duplicates, and can be undone', async () => {
    let writes = 0;
    let failing = true;
    const app = await renderPassApp({
      element: null,
      intercept: ({ path }) =>
        path === '/api/items/import' && ++writes === 3 && failing
          ? new Response('no', { status: 500 })
          : undefined,
    });
    const vaultId = app.state.vaults[0]?.id ?? '';
    const file = contents(250);
    const journal = newJournal();
    const progress: number[] = [];
    const run = (plan: ReturnType<typeof planImport>) =>
      runImport({
        key: app.key,
        vaultId,
        plan,
        journal,
        onProgress: (done) => progress.push(done),
      });

    await expect(run(planImport(file, []))).rejects.toThrow();
    expect(app.state.items).toHaveLength(200);
    expect(progress).toEqual([100, 200]);

    failing = false;
    const rest = planImport(file, await app.read());
    expect(planSize(rest)).toBe(50);
    await run(rest);
    expect(app.state.items).toHaveLength(250);
    expect(new Set((await app.read()).map((item) => item.content.title)).size).toBe(250);
    expect(journal.created).toHaveLength(250);

    await undoImport(app.key, journal);
    expect(app.state.items).toHaveLength(0);
  });

  it('gives back what it made of Pass’ own export', async () => {
    const app = await renderPassApp({ element: null, items: [login('Acme'), login('Globex')] });
    await waitFor(() => expect(app.state.items).toHaveLength(2));
    const items = await app.read();
    const vaultId = app.state.vaults[0]?.id;
    const vault = {
      id: vaultId ?? '',
      revision: 1,
      createdAt: '',
      content: { name: 'Personal', color: 'blue' as const },
    };
    const exported = toPassJson([vault], items, () => vaultId);
    const back = parseImport('pass.json', new TextEncoder().encode(exported));
    // Already there: nothing is made twice.
    expect(planSize(planImport(back.items, items))).toBe(0);
    const journal = newJournal();
    await runImport({
      key: app.key,
      vaultId: vaultId ?? '',
      plan: planImport(back.items, []),
      journal,
      onProgress: () => {},
    });
    const all = await app.read();
    expect(all.map((item) => item.content.title).sort()).toEqual([
      'Acme',
      'Acme',
      'Globex',
      'Globex',
    ]);
    expect(all.filter((item) => item.content.title === 'Acme')[1]?.content).toEqual(
      all.filter((item) => item.content.title === 'Acme')[0]?.content,
    );
  });
});
