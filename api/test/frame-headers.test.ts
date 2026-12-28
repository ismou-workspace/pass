import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CORE_URL, createPassTest } from './support/pass-test-app';

const webRoot = mkdtempSync(join(tmpdir(), 'pass-web-'));
writeFileSync(join(webRoot, 'index.html'), '<!doctype html><title>Pass</title>');
afterAll(() => rmSync(webRoot, { recursive: true }));

describe('framing', () => {
  const test = createPassTest({ webRoot });
  const headersOf = async (path: string) => {
    const response = await test.pass.app.request(path);
    expect(response.status).toBe(200);
    return response.headers;
  };

  it('lets the core alone frame the settings page', async () => {
    for (const path of ['/settings/frame', '/settings/frame/extension']) {
      const headers = await headersOf(path);
      expect(headers.get('content-security-policy')).toBe(`frame-ancestors 'self' ${CORE_URL}`);
      expect(headers.get('x-frame-options')).toBeNull();
    }
  });

  it('lets no other page be framed by another origin', async () => {
    for (const path of ['/', '/settings', '/settings/extension', '/lock', '/settings/frames']) {
      const headers = await headersOf(path);
      expect(headers.get('x-frame-options')).toBe('SAMEORIGIN');
      expect(headers.get('content-security-policy') ?? '').not.toContain(CORE_URL);
    }
  });
});
