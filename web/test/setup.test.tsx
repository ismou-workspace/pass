import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderPassApp, submit, type } from './support/pass-app';

const STRONG = 'vivid-otter-91 plays Zither at dawn';

describe('setting the vault up', () => {
  it('refuses a short password and keeps the server unwritten', async () => {
    const { requests } = await renderPassApp({ fresh: true });
    type(await screen.findByLabelText('Master password'), 'short');
    type(screen.getByLabelText('Confirm master password'), 'short');
    submit(screen.getByLabelText('Confirm master password'));
    expect(requests('POST', '/api/vault-key')).toHaveLength(0);
  });

  it('wraps a key and shows the recovery key before the vault', async () => {
    const { requests, sent } = await renderPassApp({ fresh: true });
    type(await screen.findByLabelText('Master password'), STRONG);
    type(screen.getByLabelText('Confirm master password'), STRONG);
    // The estimator loads on its own: the form says the strength once it has.
    await screen.findByText(/strong/i, undefined, { timeout: 10_000 });
    submit(screen.getByLabelText('Confirm master password'));
    expect(await screen.findByText('Your recovery key')).toBeTruthy();
    expect(requests('POST', '/api/vault-key')).toHaveLength(1);
    expect(JSON.stringify(sent)).not.toContain(STRONG);
  });
});
