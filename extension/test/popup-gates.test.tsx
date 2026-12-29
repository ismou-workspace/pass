import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { browser } from 'wxt/browser';
import { PopupPage } from '../src/pages/popup/popup-page';
import { local, session } from '../src/shared/storage';
import {
  background,
  close,
  field,
  fieldShown,
  press,
  reset,
  SIGNED_IN,
  see,
  show,
  vault,
  write,
} from './support/page';

beforeEach(reset);
afterEach(close);

const signedOut = (more: object = {}) => ({ status: () => ({ signedIn: false, ...more }) });
const signedIn = { status: () => SIGNED_IN };
const popup = async () => show(<PopupPage />);

describe('the popup’s doors', () => {
  it('signed out: asks the Ismou’s address, and says when there is none', async () => {
    const asked = background({
      ...signedOut(),
      'sign-in': () => {
        throw new Error('Discovery failed.');
      },
    });
    await popup();
    await see('Sign in to Pass');
    await write(field('Your Ismou address'), 'home.example');
    await press('Sign in');
    await see('There’s no Ismou server at this address');
    expect(asked).toContainEqual({ type: 'sign-in', coreUrl: 'home.example' });
  });

  it('asks for the sites before reaching the Ismou', async () => {
    let granted = false;
    Object.defineProperty(browser, 'permissions', {
      value: {
        contains: async () => granted,
        request: async () => {
          granted = true;
          return true;
        },
      },
      configurable: true,
    });
    const asked = background({ ...signedOut(), 'sign-in': () => ({ signedIn: false }) });
    await popup();
    await see('Sign in to Pass');
    await write(field('Your Ismou address'), 'home.example');
    await press('Sign in');
    await see('Allow Pass on websites');
    expect(asked.filter(({ type }) => type === 'sign-in')).toEqual([]);
    await press('Continue');
    await see('Sign in to Pass');
    expect(asked.filter(({ type }) => type === 'sign-in')).toHaveLength(1);
  });

  it('signed out after a while: says so', async () => {
    background(signedOut({ sessionOver: { coreUrl: 'https://ismou.test', email: 'a@b.c' } }));
    await popup();
    await see('Sign in again');
  });

  it('no vault yet, then still none', async () => {
    background(signedIn);
    await vault({ unlocked: false, set: false });
    await popup();
    await see('You don’t have a vault yet');
    await see('Only you know it. Ismou never stores it.');
    await press('I’ve already created it');
    await see('Still no vault');
    await see('ada@ismou.test has no vault yet');
  });

  it('locked: the master password, never the vault', async () => {
    background(signedIn);
    await vault({ unlocked: false });
    await popup();
    await see('Pass is locked');
    await see('Signed in as ada@ismou.test');
    await see('Master password');
    field('Master password');
    expect(document.body.textContent).not.toContain('Town Hall');
  });

  it('locked with a PIN: six boxes first', async () => {
    background(signedIn);
    await vault({ unlocked: false });
    await local.set('pin', { unlockKeyId: 'k' } as never);
    await popup();
    await see('Enter the PIN for this browser');
    await see('Use master password');
  });

  it('unlocked: the site’s logins, filled by the background', async () => {
    const asked = background({ ...signedIn, 'fill-item': () => ({ filled: false }) });
    await vault();
    await popup();
    await see('Town Hall');
    await see('example.com');
    await press('Fill in');
    await see('No form to fill in on this page');
    expect(asked).toContainEqual(expect.objectContaining({ type: 'fill-item', tabId: 7 }));
  });

  it('unlocked, the server silent: the device’s copy, and says so', async () => {
    background(signedIn);
    const { server } = await vault();
    server.down = true;
    await popup();
    await see('Your server didn’t respond. You can still fill in what’s saved here.');
    await see('Town Hall');
  });

  it('on plain HTTP, the secure site’s login is only copied', async () => {
    background(signedIn);
    await vault({ url: 'http://example.com/in' });
    await popup();
    await see('Saved for the secure version of this site');
    expect(document.body.textContent).not.toContain('Fill in');
  });

  it('copies a password through the background, to be cleared', async () => {
    const asked = background(signedIn);
    await vault();
    await popup();
    await see('Town Hall');
    await press('Copy password');
    await see('It clears in 30 seconds');
    expect(asked).toContainEqual({ type: 'copy', text: 'pw', secret: true });
  });

  it('a page that is no site shows everything', async () => {
    background(signedIn);
    await vault({ url: 'about:blank' });
    await popup();
    await see('Town Hall');
    expect(document.body.textContent).not.toContain('For forms on this site');
  });

  it('keeps what was typed while the window was closed', async () => {
    background(signedIn);
    await vault();
    await popup();
    await see('Town Hall');
    await press('Add');
    await press('Login');
    await see('New login');
    await write(await fieldShown('Title'), 'Municipal pool');
    await close();
    await popup();
    await see('New login');
    expect((await fieldShown('Title')).value).toBe('Municipal pool');
    await press('Cancel');
    expect(await session.get('draft')).toBeUndefined();
  });
});
