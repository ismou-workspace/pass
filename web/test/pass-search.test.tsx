import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useVaultItems } from '../src/features/items/use-vault-items';
import { usePassSearch } from '../src/features/search/use-pass-search';
import { login, renderPassApp } from './support/pass-app';

describe('what the bar is told', () => {
  it('is titles and addresses of items, the trash left out, and nothing else of them', async () => {
    const probe: { search?: ReturnType<typeof usePassSearch>; count?: number } = {};
    function Component() {
      probe.search = usePassSearch();
      probe.count = useVaultItems().items.length;
      return null;
    }
    const app = await renderPassApp({
      element: <Component />,
      items: [login('Acme'), login('Acme old', { trashed: true } as never), login('Globex')],
    });
    await waitFor(() => expect(probe.count).toBe(3));
    const found = await probe.search?.('acme');
    const acme = app.state.items[0]?.id;
    expect(found).toEqual({ locked: false, results: [{ title: 'Acme', path: `/items/${acme}` }] });
    const byPassword = await probe.search?.('Secret');
    expect(byPassword).toEqual({ locked: false, results: [] });
  });

  it('is only that it is locked, while it is', async () => {
    const probe: { search?: ReturnType<typeof usePassSearch> } = {};
    function Component() {
      probe.search = usePassSearch();
      return null;
    }
    await renderPassApp({ element: <Component />, gated: false, locked: true });
    await waitFor(async () => expect(await probe.search?.('acme')).toEqual({ locked: true }));
  });
});
