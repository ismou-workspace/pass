import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LOCK_CHANNEL } from '../src/features/lock/lock-channel';
import { login, PASSWORD, renderPassApp, submit, type } from './support/pass-app';

describe('locking', () => {
  it('unlocks with the master password and shows what was asked', async () => {
    await renderPassApp({ locked: true, items: [login('Acme')] });
    const field = await screen.findByLabelText('Master password');
    type(field, PASSWORD);
    submit(field);
    expect((await screen.findAllByText('Acme')).length).toBeGreaterThan(0);
  });

  it('refuses a wrong master password', async () => {
    await renderPassApp({ locked: true, items: [login('Acme')] });
    const field = await screen.findByLabelText('Master password');
    type(field, 'wrong password');
    submit(field);
    expect(await screen.findByText('Incorrect master password.')).toBeTruthy();
    expect(screen.queryByText('Acme')).toBeNull();
  });

  it('takes everything decrypted with it, when another page locks', async () => {
    const { queryClient } = await renderPassApp({ items: [login('Acme')] });
    await screen.findAllByText('Acme');
    new BroadcastChannel(LOCK_CHANNEL).postMessage({ type: 'lock' });
    await screen.findByLabelText('Master password');
    expect(screen.queryByText('Acme')).toBeNull();
    for (const root of ['items', 'vaults', 'settings']) {
      const held = queryClient.getQueriesData({ queryKey: [root] });
      expect(held.filter(([, data]) => data !== undefined)).toEqual([]);
    }
  });

  it('locks from the /lock address and leaves nothing shown', async () => {
    const { router } = await renderPassApp({ path: '/lock', items: [login('Acme')] });
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    await screen.findByLabelText('Master password');
  });

  it('never sends the master password or a password in the clear', async () => {
    const { sent } = await renderPassApp({ locked: true, items: [login('Acme')] });
    const field = await screen.findByLabelText('Master password');
    type(field, PASSWORD);
    submit(field);
    await screen.findAllByText('Acme');
    const bodies = JSON.stringify(sent);
    expect(bodies).not.toContain(PASSWORD);
    expect(bodies).not.toContain('Acme-Secret-9!kd');
  });
});
