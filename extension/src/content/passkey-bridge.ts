import { ask } from '../shared/messaging';
import type { PasskeyCreateRequest, PasskeyGetRequest, PasskeyResult } from '../shared/protocol';

const PAGE = 'ismou-pass-page';
const EXTENSION = 'ismou-pass-content';

/**
 * Carries the page world's passkey requests to the background, and its answers back. The page
 * could post such requests itself: it gains nothing it couldn't ask WebAuthn for, and the origin
 * the background checks is the frame's, which the browser gives.
 */
export function bridgePasskeys(window: Window): () => void {
  const onMessage = (event: MessageEvent) => {
    if (event.source !== window || event.data?.source !== PAGE) return;
    const { id, kind, request } = event.data as {
      id: string;
      kind: 'create' | 'get';
      request: PasskeyCreateRequest | PasskeyGetRequest;
    };
    const answer =
      kind === 'create'
        ? ask('passkey-create', { passkey: request as PasskeyCreateRequest })
        : ask('passkey-get', { passkey: request as PasskeyGetRequest });
    void answer
      .catch((): PasskeyResult => ({ kind: 'fallback' }))
      .then((result) =>
        window.postMessage(
          { source: EXTENSION, id, result },
          window.location.origin === 'null' ? '*' : window.location.origin,
        ),
      );
  };
  window.addEventListener('message', onMessage);
  return () => window.removeEventListener('message', onMessage);
}
