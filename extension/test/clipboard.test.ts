import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { CLEAR_ALARM, clearClipboard, copy } from '../src/background/clipboard';
import { isOffscreenRequest, writeClipboard } from '../src/shared/offscreen';

const written: string[] = [];

beforeEach(() => {
  fakeBrowser.reset();
  written.length = 0;
  // Firefox's way: the background page writes itself.
  Object.defineProperty(browser, 'offscreen', { value: undefined, configurable: true });
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async (text: string) => void written.push(text) },
    configurable: true,
  });
});

afterEach(() => vi.restoreAllMocks());

describe('what the extension copies', () => {
  it('a secret is cleared half a minute later', async () => {
    await copy('hunter2', true);
    expect(written).toEqual(['hunter2']);
    const alarm = await browser.alarms.get(CLEAR_ALARM);
    expect(alarm?.scheduledTime).toBeGreaterThan(Date.now() + 25_000);
    expect(alarm?.scheduledTime).toBeLessThanOrEqual(Date.now() + 30_000);
    await clearClipboard();
    expect(written).toEqual(['hunter2', '']);
  });

  it('a name copied over a secret stays', async () => {
    await copy('hunter2', true);
    await copy('ada', false);
    expect(await browser.alarms.get(CLEAR_ALARM)).toBeUndefined();
  });

  it('goes through Chromium’s offscreen document', async () => {
    const createDocument = vi.fn(async () => {});
    Object.defineProperty(browser, 'offscreen', {
      value: { createDocument },
      configurable: true,
    });
    const send = vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue({ ok: true } as never);
    await copy('hunter2', false);
    expect(createDocument).toHaveBeenCalledWith(
      expect.objectContaining({ url: '/offscreen.html', reasons: ['CLIPBOARD'] }),
    );
    expect(send).toHaveBeenCalledWith({ target: 'offscreen', text: 'hunter2' });
    expect(written).toEqual([]);
  });
});

describe('the offscreen document', () => {
  it('writes for the background only, never for a content script', () => {
    const request = { target: 'offscreen', text: 'x' };
    const id = browser.runtime.id;
    expect(isOffscreenRequest(request, { id })).toBe(true);
    expect(isOffscreenRequest(request, { id, tab: { id: 1 } })).toBe(false);
    expect(isOffscreenRequest(request, { id: 'another' })).toBe(false);
    expect(isOffscreenRequest({ type: 'lock' }, { id })).toBe(false);
  });

  it('puts any text in the copy, the empty one too', () => {
    const data: string[] = [];
    document.execCommand = () => {
      const event = new Event('copy', { cancelable: true });
      Object.defineProperty(event, 'clipboardData', {
        value: { setData: (_type: string, text: string) => data.push(text) },
      });
      document.dispatchEvent(event);
      return true;
    };
    expect(writeClipboard(document, '')).toBe(true);
    expect(writeClipboard(document, 'pw')).toBe(true);
    expect(data).toEqual(['', 'pw']);
  });
});
