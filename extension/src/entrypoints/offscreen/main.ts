import { browser } from 'wxt/browser';
import { isOffscreenRequest, writeClipboard } from '../../shared/offscreen';

browser.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  if (!isOffscreenRequest(message, sender)) return false;
  sendResponse({ ok: writeClipboard(document, message.text) });
  return false;
});
