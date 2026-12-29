import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { login, renderPassApp, submit } from './support/pass-app';

describe('the trash', () => {
  it('shows its words and the one button above the list, when something is in it', async () => {
    await renderPassApp({ path: '/trash', items: [{ ...login('Acme'), trashed: true }] });
    expect(await screen.findByText('Items are deleted permanently after 30 days.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Empty trash' })).toBeTruthy();
  });

  it('shows no button to empty it when it is empty', async () => {
    await renderPassApp({ path: '/trash', items: [login('Acme')] });
    expect(await screen.findByText('Trash is empty')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Empty trash' })).toBeNull();
  });
});

describe('the search', () => {
  it('lists every kind with its number, in a column that wraps them', async () => {
    await renderPassApp({ path: '/?q=Acme', items: [login('Acme')] });
    const kinds = await screen.findByRole('group', { name: 'Kind' });
    expect(within(kinds).getByRole('button', { name: /^Notes/ })).toBeTruthy();
    expect(within(kinds).getByRole('button', { name: /^All/ })).toBeTruthy();
  });

  it('shows no kinds when nothing is found: the words stand alone on the page', async () => {
    await renderPassApp({ path: '/?q=zzz', items: [login('Acme')] });
    expect(await screen.findByText('No results for “zzz”')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Kind' })).toBeNull();
  });
});

describe('an item’s reader', () => {
  it('groups its favourite, edit and actions in one group, and shows a site by its host', async () => {
    const app = await renderPassApp({
      items: [login('Town Hall', { urls: ['https://townhall.example/'] })],
    });
    await screen.findAllByText('Town Hall');
    await app.router.navigate(`/?item=${app.state.items[0]?.id ?? ''}`);
    const group = await screen.findByRole('group', { name: 'Actions' });
    expect(within(group).getByRole('button', { name: 'Favourite' })).toBeTruthy();
    expect(within(group).getByRole('button', { name: 'Edit' })).toBeTruthy();
    expect(await screen.findByText('townhall.example')).toBeTruthy();
    expect(screen.queryByText('https://townhall.example/')).toBeNull();
  });
});

describe('a vault', () => {
  it('is named with its example and explained under the field, only when new', async () => {
    await renderPassApp({ path: '/vaults' });
    fireEvent.click(await screen.findByRole('button', { name: 'New vault' }));
    expect(await screen.findByPlaceholderText('Walking Club')).toBeTruthy();
    expect(
      screen.getByText('Use vaults to group items, for example for work, family or a club.'),
    ).toBeTruthy();
  });
});

describe('the import', () => {
  it('has one drop line, its formats inside the zone, and Cancel while choosing', async () => {
    await renderPassApp({ path: '/' });
    fireEvent.click(await screen.findByRole('button', { name: 'Import' }));
    expect(await screen.findByText('Choose a file')).toBeTruthy();
    expect(screen.getAllByText('Drop here')).toHaveLength(1);
    expect(screen.queryByText('Drop the file here')).toBeNull();
    expect(screen.getByText(/Bitwarden/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
  });
});

describe('the export', () => {
  it('says the master password is missing, and writes nothing', async () => {
    const made = vi.fn(() => 'blob:pass');
    URL.createObjectURL = made;
    URL.revokeObjectURL = () => {};
    await renderPassApp({ path: '/settings', items: [login('Acme')] });
    fireEvent.click(await screen.findByRole('button', { name: /^Export/ }));
    submit(await screen.findByLabelText('Master password'));
    expect(await screen.findByText('Enter your master password.')).toBeTruthy();
    expect(made).not.toHaveBeenCalled();
  });
});

describe('the master password', () => {
  it('measures a new one before anything is typed, and changes it with “Change password”', async () => {
    await renderPassApp({ path: '/settings' });
    fireEvent.click(await screen.findByRole('button', { name: /^Master password/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Change master password' });
    expect(within(dialog).getByRole('status').textContent).toBe('Strength');
    expect(within(dialog).getByRole('button', { name: 'Change password' })).toBeTruthy();
  });
});

describe('the settings', () => {
  it('groups them as the preview does', async () => {
    await renderPassApp({ path: '/settings' });
    for (const name of [
      'Security',
      'On this device',
      'Autofill',
      'New accounts',
      'Import and export',
    ]) {
      expect(await screen.findByRole('heading', { name })).toBeTruthy();
    }
  });
});

describe('the recovery key', () => {
  it('has its example as the placeholder', async () => {
    await renderPassApp({ locked: true, items: [login('Acme')] });
    fireEvent.click(await screen.findByRole('button', { name: 'Use recovery key' }));
    expect(await screen.findByPlaceholderText('XXXX-XXXX-XXXX-…')).toBeTruthy();
  });
});
