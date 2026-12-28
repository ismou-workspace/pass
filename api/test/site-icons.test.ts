import { fillPath } from '@ismou-workspace/contracts';
import { PASS_API_PATHS } from '@ismou-workspace/pass-contracts';
import { PublicWebError, type PublicWebRequest } from '@ismou-workspace/server-kit';
import { describe, expect, it } from 'vitest';
import { createSiteIconService, iconLinksOf } from '../src/modules/site-icons/site-icon.service';
import { ADA, createPassTest } from './support/pass-test-app';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const ICO = Buffer.from([0, 0, 1, 0, 1, 0]);

/** A small web: what each address answers, everything else a 404. */
function fakeWeb(pages: Record<string, { type: string; body: string | Buffer }>) {
  const asked: string[] = [];
  const fetchPublic = async (address: string, request: PublicWebRequest) => {
    asked.push(address);
    const page = pages[address];
    if (!page) throw new PublicWebError('The server answered 404.', { answered: true });
    if (request.contentTypes && !request.contentTypes.has(page.type))
      throw new PublicWebError('Not what was asked.', { answered: true });
    return { url: new URL(address), contentType: page.type, body: Buffer.from(page.body) };
  };
  return { fetchPublic, asked };
}

const iconPath = (host: string) => fillPath(PASS_API_PATHS.siteIcon, { host });

describe('site icons', () => {
  it("are the page's best icon, for signed-in accounts only", async () => {
    const web = fakeWeb({
      'https://example.com/': {
        type: 'text/html',
        body: `<html><head><link rel="icon" href="/small.png" sizes="16x16">
          <link rel="icon" type="image/svg+xml" href="/icon.svg">
          <link href='/touch.png' rel='apple-touch-icon'></head></html>`,
      },
      'https://example.com/touch.png': { type: 'image/png', body: PNG },
    });
    const { send, signIn, extension } = createPassTest({ fetchPublic: web.fetchPublic });

    expect((await send({}, 'GET', iconPath('example.com'))).status).toBe(401);
    const found = await send(signIn(ADA), 'GET', iconPath('example.com'));
    expect(found.status).toBe(200);
    expect(found.headers.get('content-type')).toBe('image/png');
    expect(found.headers.get('content-security-policy')).toContain('sandbox');
    expect(Buffer.from(await found.arrayBuffer())).toEqual(PNG);

    // Kept: asked once, whoever asks again.
    expect((await send(extension(ADA), 'GET', iconPath('example.com'))).status).toBe(200);
    expect(web.asked.filter((address) => address === 'https://example.com/')).toHaveLength(1);
  });

  it("fall back to /favicon.ico, then to the registrable domain's", async () => {
    const web = fakeWeb({
      'https://example.org/favicon.ico': { type: 'image/x-icon', body: ICO },
    });
    const { send, signIn } = createPassTest({ fetchPublic: web.fetchPublic });
    const found = await send(signIn(ADA), 'GET', iconPath('accounts.example.org'));
    expect(found.status).toBe(200);
    expect(found.headers.get('content-type')).toBe('image/x-icon');
  });

  it('are 404 for a site without one, and never fetched for anything but a site of the web', async () => {
    const web = fakeWeb({});
    const { send, signIn } = createPassTest({ fetchPublic: web.fetchPublic });
    expect((await send(signIn(ADA), 'GET', iconPath('nothing.example.com'))).status).toBe(404);
    web.asked.length = 0;
    for (const host of ['localhost', '127.0.0.1', '169.254.169.254', 'nas.local']) {
      expect((await send(signIn(ADA), 'GET', iconPath(host))).status, host).toBe(404);
    }
    expect(web.asked).toEqual([]);
  });
});

describe("a page's icon links", () => {
  it('rank Apple touch icons first, then larger ones, never SVG', () => {
    const page = new URL('https://example.com/home/');
    const links = iconLinksOf(
      `<link rel="shortcut icon" href="favicon.ico">
       <link rel="icon" sizes="32x32" href="https://cdn.example.com/32.png">
       <link rel="icon" href="logo.svg">
       <link rel="apple-touch-icon-precomposed" href="/apple.png?v=1&amp;x=2">
       <link rel="stylesheet" href="/style.css">
       <link rel="icon" href="javascript:alert(1)">`,
      page,
    ).map((url) => url.href);
    expect(links).toEqual([
      'https://example.com/apple.png?v=1&x=2',
      'https://cdn.example.com/32.png',
      'https://example.com/home/favicon.ico',
    ]);
  });
});

describe('the search for icons', () => {
  it('forgets a site it could not reach within minutes, one without an icon only in hours', async () => {
    let clock = 0;
    let reachable = false;
    let asked = 0;
    const service = createSiteIconService({
      now: () => clock,
      fetchPublic: async (address) => {
        asked += 1;
        if (!reachable) throw new PublicWebError('getaddrinfo EAI_AGAIN');
        if (address === 'https://example.com/favicon.ico')
          return { url: new URL(address), contentType: 'image/x-icon', body: ICO };
        throw new PublicWebError('The server answered 404.', { answered: true });
      },
    });

    expect(await service.icon('example.com')).toBeNull();
    reachable = true;
    expect(await service.icon('example.com')).toBeNull();
    clock += 3 * 60 * 1000;
    expect(await service.icon('example.com')).not.toBeNull();

    asked = 0;
    expect(await service.icon('nothing.example.net')).toBeNull();
    clock += 3 * 60 * 1000;
    expect(await service.icon('nothing.example.net')).toBeNull();
    expect(asked).toBeGreaterThan(0);
    const after = asked;
    clock += 60 * 60 * 1000;
    expect(await service.icon('nothing.example.net')).toBeNull();
    expect(asked).toBe(after);
  });

  it('searches a few sites at once, the others waiting their turn', async () => {
    let running = 0;
    let most = 0;
    const service = createSiteIconService({
      fetchPublic: async (address) => {
        running += 1;
        most = Math.max(most, running);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running -= 1;
        if (address.endsWith('/favicon.ico'))
          return { url: new URL(address), contentType: 'image/x-icon', body: ICO };
        throw new PublicWebError('The server answered 404.', { answered: true });
      },
    });

    const hosts = Array.from({ length: 30 }, (_, index) => `site${index}.example.com`);
    const icons = await Promise.all(hosts.map((host) => service.icon(host)));

    expect(icons.every((icon) => icon !== null)).toBe(true);
    expect(most).toBeLessThanOrEqual(8);
  });
});
