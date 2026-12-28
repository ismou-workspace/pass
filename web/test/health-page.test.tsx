import { encryptItemContent } from '@ismou-workspace/pass-contracts/vault';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { login, renderPassApp } from './support/pass-app';

const PASSWORD = 'Acme-Secret-9!kd';

async function sha1(text: string) {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

describe('the breach check', () => {
  it('runs when asked only, sends five characters of a hash, and keeps what it found', async () => {
    const hash = await sha1(PASSWORD);
    const app = await renderPassApp({
      path: '/health',
      items: [login('Acme')],
      intercept: ({ path }) =>
        path.startsWith('/range/') ? new Response(`${hash.slice(5)}:7\r\n`) : undefined,
    });
    const check = await screen.findByRole('button', { name: 'Check for breaches' });
    expect(app.requests('GET', '/range/')).toHaveLength(0);
    fireEvent.click(check);
    expect((await screen.findAllByText('Found in a breach')).length).toBeGreaterThan(0);
    const asked = app.requests('GET', '/range/');
    expect(asked.map((one) => one.path)).toEqual([`/range/${hash.slice(0, 5)}`]);
    // The result is encrypted with the settings: nothing readable went to the server.
    await waitFor(() => expect(app.state.settings.revision).toBeGreaterThan(0));
    expect(JSON.stringify(app.sent)).not.toContain(PASSWORD);
    expect(app.state.settings.content).not.toContain(app.state.items[0]?.id ?? '-');
  });

  it('forgets a result once the password changed', async () => {
    const hash = await sha1(PASSWORD);
    const app = await renderPassApp({
      path: '/health',
      items: [login('Acme')],
      intercept: ({ path }) =>
        path.startsWith('/range/') ? new Response(`${hash.slice(5)}:7\r\n`) : undefined,
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Check for breaches' }));
    await screen.findAllByText('Found in a breach');
    const [item] = app.state.items;
    if (item) {
      item.revision += 1;
      item.content = await encryptItemContent(
        app.key,
        item.id,
        login('Acme', { password: 'vivid-otter-91 plays Zither at dawn' } as never),
      );
    }
    await app.queryClient.invalidateQueries({ queryKey: ['items'] });
    await waitFor(() => expect(screen.queryByText('Found in a breach')).toBeNull());
  });
});
