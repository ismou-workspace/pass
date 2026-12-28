import { type Browser, browser } from 'wxt/browser';
import type { Message, Requests, RequestType, TabMessage } from './protocol';

/** A request the background refused: its message, carried back. */
export class BackgroundError extends Error {
  override readonly name = 'BackgroundError';
}

interface Answer {
  ok: boolean;
  value?: unknown;
  error?: string;
}

/** Asks the background, and waits for its answer. */
export async function ask<Type extends RequestType>(
  type: Type,
  request: Requests[Type]['request'],
): Promise<Requests[Type]['response']> {
  const answer = (await browser.runtime.sendMessage({ type, ...request })) as Answer | undefined;
  if (!answer) throw new BackgroundError('The extension did not answer.');
  if (!answer.ok) throw new BackgroundError(answer.error ?? 'The extension failed.');
  return answer.value as Requests[Type]['response'];
}

export type Handlers = {
  [Type in RequestType]: (
    request: Extract<Message, { type: Type }>,
    sender: Browser.runtime.MessageSender,
  ) => Promise<Requests[Type]['response']>;
};

/**
 * Answers the extension's requests (in the background). Answers go through `sendResponse`, which
 * both Chromium and Firefox keep open while `true` is returned.
 */
export function answerRequests(handlers: Handlers): void {
  browser.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    const type = (message as { type?: unknown } | null)?.type;
    if (typeof type !== 'string' || !(type in handlers)) return false;
    const handler = handlers[type as RequestType] as (
      request: unknown,
      sender: Browser.runtime.MessageSender,
    ) => Promise<unknown>;
    handler(message, sender).then(
      (value) => sendResponse({ ok: true, value } satisfies Answer),
      (error: unknown) =>
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        } satisfies Answer),
    );
    return true;
  });
}

/** Tells a tab's content scripts (one frame, or all of them): what one of them answered. */
export async function tell(tabId: number, message: TabMessage, frameId?: number): Promise<unknown> {
  try {
    return await browser.tabs.sendMessage(
      tabId,
      message,
      frameId === undefined ? undefined : { frameId },
    );
  } catch {
    // The tab has no content script (a browser page, a page still loading).
    return undefined;
  }
}
