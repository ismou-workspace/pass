import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { login, renderPassApp, type } from './support/pass-app';

async function openEditor() {
  const app = await renderPassApp({ items: [login('Acme')] });
  await screen.findAllByText('Acme');
  const id = app.state.items[0]?.id ?? '';
  await app.router.navigate(`/?item=${id}`);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
  const title = await screen.findByLabelText('Title');
  return { app, title };
}

describe('saving over a change made elsewhere', () => {
  it('asks, shows the other version, and saves mine when told', async () => {
    const { app, title } = await openEditor();
    const [stored] = app.state.items;
    if (stored) stored.revision += 1;
    type(title, 'Acme mine');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Changed on another device')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'View latest version' }));
    expect(await screen.findByDisplayValue('Acme')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to my version' }));
    expect(await screen.findByDisplayValue('Acme mine')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save mine anyway' }));
    await waitFor(async () => expect((await app.read())[0]?.content.title).toBe('Acme mine'));
  });

  it('asks before throwing away what was typed', async () => {
    const { title } = await openEditor();
    type(title, 'Acme edited');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('Discard your changes?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.getByDisplayValue('Acme edited')).toBeTruthy();
  });
});
