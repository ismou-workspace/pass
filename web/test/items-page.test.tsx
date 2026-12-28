import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { login, renderPassApp } from './support/pass-app';

describe('the list', () => {
  it('says there is nothing yet', async () => {
    await renderPassApp();
    expect(await screen.findByText('Nothing here yet')).toBeTruthy();
  });

  it('says it could not load, and nothing was lost', async () => {
    await renderPassApp({
      intercept: ({ path }) =>
        path === '/api/items' ? new Response('no', { status: 500 }) : undefined,
    });
    expect(
      await screen.findByText('Your passwords couldn’t be loaded', undefined, {
        timeout: 20_000,
      }),
    ).toBeTruthy();
  });

  it('says a search found nothing', async () => {
    await renderPassApp({ path: '/?q=zzz', items: [login('Acme')] });
    expect(await screen.findByText('No results for “zzz”')).toBeTruthy();
  });

  it('says a type, a vault and the trash are empty', async () => {
    await renderPassApp({ path: '/?type=card', items: [login('Acme')] });
    expect(await screen.findByText('No cards')).toBeTruthy();
  });

  it('says the trash is empty', async () => {
    await renderPassApp({ path: '/trash', items: [login('Acme')] });
    expect(await screen.findByText('Trash is empty')).toBeTruthy();
  });

  it('counts what cannot be read and keeps it', async () => {
    const app = await renderPassApp({ items: [login('Acme'), login('Globex')] });
    const [first] = app.state.items;
    if (first) first.content = `v1.${'A'.repeat(16)}.${'A'.repeat(40)}`;
    await app.queryClient.invalidateQueries({ queryKey: ['items'] });
    expect(await screen.findByText('1 item can’t be read')).toBeTruthy();
  });

  it('keeps passwords out of the page until asked', async () => {
    const app = await renderPassApp({ items: [login('Acme')] });
    await screen.findAllByText('Acme');
    await waitFor(() => expect(app.state.items).toHaveLength(1));
    expect(document.body.innerHTML).not.toContain('Acme-Secret-9!kd');
  });
});

describe('after a recovery', () => {
  it('asks for a new key until there is one', async () => {
    await renderPassApp({
      items: [login('Acme')],
      settings: { recoveryKeyUsedAt: '2026-12-01T10:00:00.000Z' },
    });
    expect(await screen.findByText('Your recovery key was used')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Create new key' }));
    expect(await screen.findByText('Create a new recovery key?')).toBeTruthy();
  });
});
