import { browser } from 'wxt/browser';
import type { OffscreenRequest } from '../shared/offscreen';

/*
 * What the extension copies, written by its background: a secret is cleared 30 seconds later by
 * an alarm, the window that asked closed or not. What was copied since may be erased too:
 * reading the clipboard would need one more permission.
 */

export const CLEAR_ALARM = 'clear-clipboard';
/** How long a copied secret stays. */
const SECRET_STAYS_MINUTES = 0.5;

let opening: Promise<void> | undefined;

/** Chromium's one offscreen document, opened when there is none. */
function openOffscreen(): Promise<void> {
  opening ??= browser.offscreen
    .createDocument({
      url: '/offscreen.html',
      reasons: ['CLIPBOARD'],
      justification: 'Copying a password, and clearing it from the clipboard later.',
    })
    .catch((error: unknown) => {
      if (!/single offscreen/i.test(String(error))) throw error;
    })
    .finally(() => {
      opening = undefined;
    });
  return opening;
}

async function write(text: string): Promise<void> {
  // Firefox's background is a page: it writes itself.
  if (!browser.offscreen) return navigator.clipboard.writeText(text);
  await openOffscreen();
  const request: OffscreenRequest = { target: 'offscreen', text };
  const answer = (await browser.runtime.sendMessage(request)) as { ok?: boolean } | undefined;
  if (!answer?.ok) throw new Error('The clipboard could not be written.');
}

/** Copies; a `secret` is cleared later, anything else replaces one and stays. */
export async function copy(text: string, secret: boolean): Promise<void> {
  await write(text);
  await browser.alarms.clear(CLEAR_ALARM);
  if (secret) browser.alarms.create(CLEAR_ALARM, { delayInMinutes: SECRET_STAYS_MINUTES });
}

export function clearClipboard(): Promise<void> {
  return write('');
}
