import { browser } from 'wxt/browser';

/*
 * Chromium's background is a service worker, without a clipboard: it asks an offscreen document
 * of the extension to write (the text never reaches a page).
 */

export interface OffscreenRequest {
  target: 'offscreen';
  /** What the clipboard holds after. */
  text: string;
}

/** Whether a message is the background's: never a content script's (those come from a tab). */
export function isOffscreenRequest(
  message: unknown,
  sender: { id?: string | undefined; tab?: unknown },
): message is OffscreenRequest {
  const request = message as Partial<OffscreenRequest> | null;
  return (
    sender.id === browser.runtime.id &&
    sender.tab === undefined &&
    request?.target === 'offscreen' &&
    typeof request.text === 'string'
  );
}

/**
 * Writes the clipboard from a document without the focus: the `copy` event's data, which takes
 * any text, the empty one included.
 */
export function writeClipboard(document: Document, text: string): boolean {
  const onCopy = (event: ClipboardEvent) => {
    event.clipboardData?.setData('text/plain', text);
    event.preventDefault();
  };
  document.addEventListener('copy', onCopy);
  try {
    return document.execCommand('copy');
  } finally {
    document.removeEventListener('copy', onCopy);
  }
}
