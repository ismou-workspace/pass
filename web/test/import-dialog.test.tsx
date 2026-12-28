import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { login, renderPassApp } from './support/pass-app';

const CSV = 'name,url,username,password\r\nHooli,https://hooli.example,ada,Hooli-Secret-7!a\r\n';

const file = (name: string, text: string) => new File([text], name);

describe('importing', () => {
  it('takes a dropped file, shows what is in it, writes it and can take it back', async () => {
    const app = await renderPassApp({ items: [login('Acme')] });
    await screen.findAllByText('Acme');
    const dropped = file('export.csv', CSV);
    fireEvent.drop(document.querySelector('[data-page]') as Element, {
      dataTransfer: {
        files: [dropped],
        items: [{ kind: 'file', type: dropped.type, getAsFile: () => dropped }],
        types: ['Files'],
      },
    });
    expect(await screen.findByText('1 item in this file')).toBeTruthy();
    expect(app.requests('POST', '/api/items/import')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Import 1 item' }));
    await waitFor(() => expect(app.state.items).toHaveLength(2));
    expect(JSON.stringify(app.sent)).not.toContain('Hooli');
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(app.state.items).toHaveLength(1));
  });

  it('says so when the server takes the file too large', async () => {
    const app = await renderPassApp({
      items: [login('Acme')],
      intercept: ({ path }) =>
        path === '/api/items/import' ? new Response('', { status: 413 }) : undefined,
    });
    await screen.findAllByText('Acme');
    const chosen = file('export.csv', CSV);
    fireEvent.drop(document.querySelector('[data-page]') as Element, {
      dataTransfer: {
        files: [chosen],
        items: [{ kind: 'file', type: chosen.type, getAsFile: () => chosen }],
        types: ['Files'],
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Import 1 item' }));
    expect(
      await screen.findByText(
        'The server refused this import: the file is too large. Split it and import the parts.',
      ),
    ).toBeTruthy();
    expect(app.state.items).toHaveLength(1);
  });
});
