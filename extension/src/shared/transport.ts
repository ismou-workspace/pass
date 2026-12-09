import { type AppTransport, xhrUpload } from '@ismou-workspace/app-client';

/** Where Pass is and the session's token; and another one once that one was refused. */
export interface SessionSource {
  current(): Promise<{ passUrl: string; token: string }>;
  renew(refused: string): Promise<{ passUrl: string; token: string }>;
}

/**
 * The extension's way to Pass: its address, the native session as a Bearer token, another
 * session opened once on a `401`. No cookie: the extension is no browser page of Pass.
 */
export function extensionTransport(source: SessionSource): AppTransport {
  let passUrl = '';
  const url = (path: string) => (/^https?:\/\//.test(path) ? path : `${passUrl}${path}`);

  async function send(path: string, init: RequestInit, token: string): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    return fetch(url(path), { ...init, headers, credentials: 'omit' });
  }

  return {
    url,
    async fetch(path, init = {}) {
      const session = await source.current();
      passUrl = session.passUrl;
      const response = await send(path, init, session.token);
      if (response.status !== 401) return response;
      const renewed = await source.renew(session.token);
      passUrl = renewed.passUrl;
      return send(path, init, renewed.token);
    },
    async upload(path, form, request = {}) {
      const session = await source.current();
      passUrl = session.passUrl;
      return xhrUpload(url(path), form, request, (xhr) => {
        xhr.setRequestHeader('Authorization', `Bearer ${session.token}`);
      });
    },
  };
}
