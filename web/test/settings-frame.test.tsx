import { SETTINGS_FRAME_CHANNEL, SETTINGS_FRAME_VERSION } from '@ismou-workspace/contracts';
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { login, type PassAppOptions, renderPassApp } from './support/pass-app';

const CORE = 'http://core.test';
const parent = { postMessage: vi.fn() };

/** The page as Settings frames it: a parent that is another window. */
function framed(options: PassAppOptions) {
  Object.defineProperty(window, 'parent', { configurable: true, get: () => parent });
  return renderPassApp({ path: '/settings/frame', ...options });
}

afterEach(() => {
  Object.defineProperty(window, 'parent', { configurable: true, get: () => window });
  parent.postMessage.mockClear();
});

const hello = (origin: string, source: unknown, page: string) =>
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', {
        origin,
        source: source as Window,
        data: {
          channel: SETTINGS_FRAME_CHANNEL,
          version: SETTINGS_FRAME_VERSION,
          type: 'hello',
          page,
        },
      }),
    );
  });

describe('the settings, framed', () => {
  it('hears its parent at the core’s address only', async () => {
    const app = await framed({ items: [login('Acme')] });
    await screen.findByText('For Pass on the web, in this browser.');
    hello('http://evil.test', parent, 'phone');
    hello(CORE, window, 'phone');
    expect(app.router.state.location.pathname).toBe('/settings/frame');
    hello(CORE, parent, 'phone');
    await waitFor(() => expect(app.router.state.location.pathname).toBe('/settings/frame/phone'));
  });

  it('tells its parent nothing of the vault, and only it', async () => {
    const app = await framed({
      items: [login('Acme')],
      settings: { signUpEmail: 'secret@example.org', neverSave: ['hidden.example'] },
    });
    await screen.findByDisplayValue('secret@example.org');
    hello(CORE, parent, 'never-saved');
    await screen.findByText('hidden.example');
    await waitFor(() => expect(parent.postMessage).toHaveBeenCalled());
    const said = JSON.stringify(parent.postMessage.mock.calls);
    for (const secret of ['Acme', 'secret@example.org', 'hidden.example', 'ada@example.com']) {
      expect(said).not.toContain(secret);
    }
    expect(parent.postMessage.mock.calls.every(([, origin]) => origin === CORE)).toBe(true);
    expect(app.state.items).toHaveLength(1);
  });

  it('turns off what needs the vault while locked', async () => {
    await framed({ locked: true });
    expect(await screen.findByText('Pass is locked')).toBeTruthy();
    // A setting is a whole row that acts; the row's name is its title and its detail.
    const rows = [
      /^Master password/,
      /^Create a new recovery key/,
      /^Import/,
      /^Export/,
      /^Delete all Pass data/,
    ];
    for (const name of rows) {
      for (const row of screen.getAllByRole('button', { name })) {
        expect((row as HTMLButtonElement).disabled).toBe(true);
      }
    }
  });
});
