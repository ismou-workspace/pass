import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';
import { MenuPage } from '../src/pages/menu/menu-page';
import type { MenuState } from '../src/shared/protocol';
import { fr } from '../src/translations/fr';
import { background, close, press, reset, SIGNED_IN, see, show } from './support/page';

beforeEach(reset);
afterEach(close);

type Ready = Extract<MenuState, { status: 'ready' }>;

const ready = (more: Partial<Ready> = {}): Ready => ({
  status: 'ready',
  form: 'sign-in',
  field: 'username',
  host: 'townhall.example',
  passUrl: 'https://pass.ismou.test',
  suggestions: [],
  passkeys: [],
  siteIcons: false,
  ...more,
});

const login = {
  itemId: 'i1',
  type: 'login' as const,
  title: 'Town Hall',
  subtitle: 'ada',
  markName: 'Town Hall',
};

async function menu(state: MenuState, answers: object = {}) {
  const asked = background({
    status: () => SIGNED_IN,
    'menu-state': () => state,
    ...answers,
  });
  await show(<MenuPage token="t1" />);
  return asked;
}

const told = (asked: { type: string }[]) =>
  asked
    .filter((message) => message.type === 'frame')
    .map((message) => (message as unknown as { message: { type: string } }).message);

async function key(name: string) {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
  });
}

describe('the menu under a field', () => {
  it('lists the site’s logins and passkeys; a press picks one', async () => {
    const asked = await menu(
      ready({
        suggestions: [login],
        passkeys: [{ itemId: 'i1', credentialId: 'c', userName: 'ada', title: 'Town Hall' }],
      }),
    );
    await see('Passkey for ada');
    await see('No password needed');
    const rows = [...document.querySelectorAll<HTMLButtonElement>('li button')];
    await act(async () => rows[0]?.click());
    expect(asked).toContainEqual({
      type: 'menu-pick',
      token: 't1',
      pick: { kind: 'item', itemId: 'i1' },
    });
  });

  it('moves with the arrows, and closes for the field on Escape', async () => {
    const asked = await menu(ready({ suggestions: [login, { ...login, itemId: 'i2' }] }));
    await see('Town Hall');
    const rows = [...document.querySelectorAll('li button')];
    await key('ArrowDown');
    expect(document.activeElement).toBe(rows[0]);
    await key('ArrowDown');
    expect(document.activeElement).toBe(rows[1]);
    await key('ArrowDown');
    expect(document.activeElement).toBe(rows[0]);
    await key('Escape');
    expect(told(asked)).toContainEqual({ type: 'close', dismissed: true });
  });

  it('offers a sign-up a password and the email', async () => {
    await menu(
      ready({ form: 'sign-up', field: 'email', generated: 'Zx9-pass', signUpEmail: 'a@b.test' }),
    );
    await see('Use a strong password');
    await see('Zx9-pass');
    await see('Your sign-up email');
  });

  it('shows the code and how long it lasts', async () => {
    await menu(
      ready({
        form: 'otp',
        field: 'otp',
        suggestions: [{ ...login, code: { value: '123456', until: Date.now() + 12_000 } }],
      }),
    );
    await see('123456');
    await see('Town Hall, 12 seconds left');
  });

  it('says when the site has no code', async () => {
    await menu(ready({ form: 'otp', field: 'otp' }));
    await see('No one-time code for this site');
  });

  it('with no login, opens a new one in the extension’s window', async () => {
    const opened = vi.fn(async () => {});
    Object.defineProperty(browser, 'action', { value: { openPopup: opened }, configurable: true });
    const asked = await menu(ready(), { 'menu-new-login': () => null });
    await see('No logins for townhall.example');
    await press('New login');
    await vi.waitFor(() => expect(opened).toHaveBeenCalled());
    expect(asked).toContainEqual({ type: 'menu-new-login', token: 't1' });
  });

  it('locked with a PIN: six digits, the attempts left after a wrong one', async () => {
    const asked = await menu(
      { status: 'locked', pin: true },
      { 'menu-unlock': () => ({ result: 'wrong', attemptsLeft: 4 }) },
    );
    await see('Enter the PIN for this browser');
    expect(document.querySelectorAll('input')).toHaveLength(6);
    await act(async () => {
      const event = new Event('paste', { bubbles: true, cancelable: true });
      Object.assign(event, { clipboardData: { getData: () => '123456' } });
      document.querySelector('input')?.dispatchEvent(event);
    });
    await see('4 tries left');
    expect(asked).toContainEqual({ type: 'menu-unlock', token: 't1', pin: '123456' });
  });

  it('locked without a PIN: never a password field in a page', async () => {
    await menu({ status: 'locked', pin: false });
    await see('never enter your master password in a web page');
    await see('Unlock Pass');
    expect(document.querySelector('input')).toBeNull();
  });

  it('signed out: says where to sign in', async () => {
    await menu({ status: 'signed-out' });
    await see('Sign in from the Pass button');
    expect(document.querySelector('input')).toBeNull();
  });

  it('speaks French', async () => {
    background({
      status: () => ({ ...SIGNED_IN, locale: 'fr' }),
      'menu-state': () => ({ status: 'locked', pin: false }),
    });
    await show(<MenuPage token="t1" />);
    await see(fr.menu?.noMaster ?? 'missing');
  });
});
