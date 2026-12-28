import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useItemActions } from '../src/features/items/use-item-actions';
import { useVaultItems } from '../src/features/items/use-vault-items';
import { useVaultDeletion } from '../src/features/vaults/use-delete-vault';
import { login, type PassAppOptions, renderPassApp } from './support/pass-app';

type Probe = ReturnType<typeof useVaultItems> & {
  actions: ReturnType<typeof useItemActions>;
  removeVault: ReturnType<typeof useVaultDeletion>;
};

async function renderActions(options: PassAppOptions) {
  const probe = { current: undefined as Probe | undefined };
  function Component() {
    const data = useVaultItems();
    const actions = useItemActions(data.vaults);
    const removeVault = useVaultDeletion();
    probe.current = { ...data, actions, removeVault };
    return null;
  }
  const app = await renderPassApp({ ...options, element: <Component /> });
  await waitFor(() => expect(probe.current?.items.length).toBe(options.items?.length));
  await waitFor(() => expect(probe.current?.vaults.length).toBeGreaterThan(0));
  return { ...app, probe: () => probe.current as Probe };
}

const undo = async () => fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
const two = {
  vaults: [
    { name: 'Personal', color: 'blue' as const },
    { name: 'Work', color: 'mint' as const },
  ],
  items: [login('Acme'), login('Globex')],
};

describe('what is done to items, and its way back', () => {
  it('moves to the trash and brings back', async () => {
    const app = await renderActions(two);
    await act(() => app.probe().actions.trash(app.probe().items));
    expect((await app.read()).every((item) => item.trashedAt)).toBe(true);
    await undo();
    await waitFor(async () =>
      expect((await app.read()).every((item) => !item.trashedAt)).toBe(true),
    );
  });

  it('moves between vaults and back', async () => {
    const app = await renderActions(two);
    const [first, second] = app.state.vaults;
    await act(() => app.probe().actions.move(app.probe().items, second?.id ?? ''));
    expect((await app.read()).map((item) => item.vaultId)).toEqual([second?.id, second?.id]);
    await undo();
    await waitFor(async () =>
      expect((await app.read()).map((item) => item.vaultId)).toEqual([first?.id, first?.id]),
    );
  });

  it('favourites and unfavourites, the password untouched', async () => {
    const app = await renderActions(two);
    await act(() => app.probe().actions.favourite(app.probe().items, true));
    const [item] = await app.read();
    expect(item?.content).toMatchObject({ favorite: true, password: 'Acme-Secret-9!kd' });
    await undo();
    await waitFor(async () => expect((await app.read())[0]?.content.favorite).toBe(false));
  });

  it('removes an app’s address and puts it back', async () => {
    const url = 'androidapp://com.acme.app';
    const app = await renderActions({
      items: [login('Acme', { urls: ['https://acme.example', url] } as never)],
    });
    await act(() => app.probe().actions.unlinkApp(app.probe().items[0] as never, url));
    expect((await app.read())[0]?.content).toMatchObject({ urls: ['https://acme.example'] });
    await undo();
    await waitFor(async () =>
      expect((await app.read())[0]?.content).toMatchObject({
        urls: ['https://acme.example', url],
      }),
    );
  });

  it('duplicates, and undoing deletes the copy', async () => {
    const app = await renderActions({ items: [login('Acme')] });
    await act(() => app.probe().actions.duplicate(app.probe().items[0] as never));
    expect((await app.read()).map((item) => item.content.title).sort()).toEqual([
      'Acme',
      'Acme (copy)',
    ]);
    await undo();
    await waitFor(async () => expect(await app.read()).toHaveLength(1));
  });

  it('says why when the item changed elsewhere since', async () => {
    const app = await renderActions({ items: [login('Acme')] });
    await act(() => app.probe().actions.trash(app.probe().items));
    const [stored] = app.state.items;
    if (stored) stored.revision += 1;
    await undo();
    expect(
      await screen.findByText(/This changed on another device, so it can’t be undone\./),
    ).toBeTruthy();
    expect((await app.read())[0]?.trashedAt).toBeTruthy();
  });

  it('deletes for good with no way back', async () => {
    const app = await renderActions({ items: [login('Acme')] });
    await act(() => app.probe().actions.erase(app.probe().items));
    expect(await app.read()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });
});

describe('deleting a vault', () => {
  it('puts its items in the trash, and undo brings both back', async () => {
    const app = await renderActions({
      vaults: two.vaults,
      items: [login('Acme', { vault: 1 } as never)],
    });
    const work = app.probe().vaults.find((vault) => vault.id === app.state.vaults[1]?.id);
    act(() => app.probe().removeVault(work as never));
    await waitFor(() => expect(app.state.vaults).toHaveLength(1));
    expect((await app.read())[0]?.trashedAt).toBeTruthy();
    await undo();
    await waitFor(() => expect(app.state.vaults).toHaveLength(2));
    await waitFor(async () => expect((await app.read())[0]?.trashedAt).toBeNull());
  });
});
