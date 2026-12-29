import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PopupPage } from '../src/pages/popup/popup-page';
import {
  background,
  close,
  named,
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

const signedIn = { status: () => SIGNED_IN };
const popup = async () => show(<PopupPage />);

/** A row of the list: its button holds the title (and the detail), so it's found by its title. */
async function openRow(title: string) {
  const button = [...document.querySelectorAll<HTMLButtonElement>('li button')].find(
    (each) => each.querySelector('b')?.textContent === title,
  );
  if (!button) throw new Error(`No row ${title}.`);
  await act(async () => button.click());
}

describe('the popup’s vault', () => {
  it('an item: its title heads the window, its rows, then what is done with it', async () => {
    background(signedIn);
    await vault();
    await popup();
    await see('Town Hall');
    await openRow('Town Hall');
    await see('Edit');
    expect(document.querySelector('h1')?.textContent).toBe('Town Hall');
    named('Fill in');
    named('Edit');
  });

  it('an item: favourites and the trash are in its menu', async () => {
    background(signedIn);
    await vault();
    await popup();
    await see('Town Hall');
    await openRow('Town Hall');
    await see('Edit');
    await press('More');
    await see('Add to favourites');
    await see('Move to Trash');
  });

  it('a search that finds nothing says so, and offers no types', async () => {
    background(signedIn);
    await vault({ card: true });
    await popup();
    await see('Town Hall');
    await press('All');
    await see('Cards');
    const search = document.querySelector<HTMLInputElement>('input[aria-label="Search Pass"]');
    if (!search) throw new Error('No search field.');
    await write(search, 'dromedary');
    await see('No results for “dromedary”');
    expect([...document.querySelectorAll('button')].some((b) => b.textContent === 'Cards')).toBe(
      false,
    );
  });

  it('settings: the PIN says what it replaces', async () => {
    background(signedIn);
    await vault();
    await popup();
    await see('Town Hall');
    await press('More');
    await press('Settings');
    await see('Unlock with a 6-digit PIN');
    await see('Instead of your master password');
  });

  it('settings: signing out is a red row of the account', async () => {
    const asked = background({ ...signedIn, 'sign-out': () => null });
    await vault();
    await popup();
    await see('Town Hall');
    await press('More');
    await press('Settings');
    await see('ada@ismou.test');
    await press('Sign out of this browser');
    expect(asked.some(({ type }) => type === 'sign-out')).toBe(true);
  });
});
