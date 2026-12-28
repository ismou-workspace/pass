import { useCallback, useEffect, useRef } from 'react';

/** How long a copied secret stays in the clipboard. */
export const CLIPBOARD_TTL_MS = 30_000;

let timer: ReturnType<typeof setTimeout> | undefined;
let waiting: (() => void) | undefined;

function forget(): void {
  clearTimeout(timer);
  if (waiting) window.removeEventListener('focus', waiting);
  waiting = undefined;
}

/**
 * Empties the clipboard. A browser lets a page write only while it has the focus: without it,
 * the emptying waits for the focus to come back.
 */
function empty(onCleared: () => void): void {
  const wait = () => {
    if (waiting) return;
    waiting = () => {
      forget();
      empty(onCleared);
    };
    window.addEventListener('focus', waiting);
  };
  if (document.hasFocus()) navigator.clipboard.writeText('').then(onCleared, wait);
  else wait();
}

/**
 * Copies a secret from a page and clears it `CLIPBOARD_TTL_MS` later, whatever happens to the
 * screen meanwhile. `onCleared` says so.
 */
export function useSecretClipboard(onCleared?: () => void): (value: string) => Promise<void> {
  const said = useRef(onCleared);
  useEffect(() => {
    said.current = onCleared;
  });
  return useCallback(async (value: string) => {
    await navigator.clipboard.writeText(value);
    forget();
    timer = setTimeout(() => empty(() => said.current?.()), CLIPBOARD_TTL_MS);
  }, []);
}
