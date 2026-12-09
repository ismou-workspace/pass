import { isSiteIconHost } from '@ismou-workspace/pass-contracts/vault';
import {
  fetchFromPublicWeb,
  PUBLIC_IMAGE_TYPES,
  type PublicWebRequest,
  type PublicWebResponse,
} from '@ismou-workspace/server-kit';
import { parse } from 'tldts';

export interface SiteIcon {
  contentType: string;
  body: Buffer;
}

/** How the service reaches the web (tests): `fetchFromPublicWeb`. */
export type FetchPublic = (
  address: string,
  request: PublicWebRequest,
) => Promise<PublicWebResponse>;

export interface SiteIconServiceOptions {
  fetchPublic?: FetchPublic;
  now?: () => number;
}

const CLIENT = 'Ismou Pass site icons';
const PAGE_MAX_BYTES = 512 * 1024;
const ICON_MAX_BYTES = 256 * 1024;
const FOUND_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MISSING_TTL_MS = 6 * 60 * 60 * 1000;
const CACHE_MAX = 5_000;

/** The `<link>`s of a page naming its icons, the best first: Apple's (180px), then the largest. */
export function iconLinksOf(html: string, page: URL): URL[] {
  const head = html.slice(0, PAGE_MAX_BYTES);
  const found: { url: URL; rank: number }[] = [];
  for (const [tag] of head.matchAll(/<link\b[^>]*>/gi)) {
    const attribute = (name: string) =>
      new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')
        .exec(tag)
        ?.slice(1)
        .find((value) => value !== undefined)
        ?.replace(/&amp;/g, '&')
        .trim();
    const rel = (attribute('rel') ?? '').toLowerCase().split(/\s+/);
    const href = attribute('href');
    if (!href || !(rel.includes('icon') || rel.some((word) => word.startsWith('apple-touch-icon'))))
      continue;
    // Pictures a browser shows without running anything: never SVG.
    if (/svg/i.test(attribute('type') ?? '') || /\.svg(?:[?#]|$)/i.test(href)) continue;
    let url: URL;
    try {
      url = new URL(href, page);
    } catch {
      continue;
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') continue;
    const size = Math.max(
      0,
      ...(attribute('sizes') ?? '')
        .split(/\s+/)
        .map((value) => Number.parseInt(value, 10))
        .filter(Number.isFinite),
    );
    const rank = rel.some((word) => word.startsWith('apple-touch-icon')) ? 10_000 : size;
    found.push({ url, rank });
  }
  return found.sort((a, b) => b.rank - a.rank).map(({ url }) => url);
}

/**
 * Sites' icons, for the logins of the list: fetched by the server (the site never sees who asks),
 * from its page's `<link rel="icon">`s, else `/favicon.ico`, else its registrable domain's.
 * Kept in memory a week (an absent one, six hours).
 */
export function createSiteIconService({
  fetchPublic = fetchFromPublicWeb,
  now = Date.now,
}: SiteIconServiceOptions = {}) {
  const cache = new Map<string, { icon: SiteIcon | null; until: number }>();
  const pending = new Map<string, Promise<SiteIcon | null>>();

  async function image(url: URL): Promise<SiteIcon | null> {
    try {
      const { contentType, body } = await fetchPublic(url.href, {
        accept: 'image/*',
        contentTypes: PUBLIC_IMAGE_TYPES,
        maxBytes: ICON_MAX_BYTES,
        client: CLIENT,
        timeoutMs: 5_000,
      });
      return body.length > 0 ? { contentType, body } : null;
    } catch {
      return null;
    }
  }

  async function iconOfHost(host: string): Promise<SiteIcon | null> {
    const home = new URL(`https://${host}/`);
    const page = await fetchPublic(home.href, {
      accept: 'text/html',
      contentTypes: new Set(['text/html', 'application/xhtml+xml']),
      maxBytes: PAGE_MAX_BYTES,
      client: CLIENT,
      timeoutMs: 5_000,
    }).catch(() => undefined);
    const candidates = page ? iconLinksOf(page.body.toString('utf8'), page.url) : [];
    candidates.push(new URL('/favicon.ico', page?.url ?? home));
    for (const candidate of candidates.slice(0, 4)) {
      const icon = await image(candidate);
      if (icon) return icon;
    }
    return null;
  }

  async function find(host: string): Promise<SiteIcon | null> {
    const own = await iconOfHost(host);
    if (own) return own;
    // `accounts.example.com` has none of its own: `example.com`'s.
    const domain = parse(host, { allowPrivateDomains: true }).domain;
    return domain && domain !== host ? icon(domain) : null;
  }

  /** A site's icon, `null` when it has none (or `host` is no site of the web). */
  async function icon(host: string): Promise<SiteIcon | null> {
    if (!isSiteIconHost(host)) return null;
    const cached = cache.get(host);
    if (cached && cached.until > now()) return cached.icon;
    const running = pending.get(host);
    if (running) return running;
    const search = find(host)
      .then((found) => {
        cache.delete(host);
        if (cache.size >= CACHE_MAX) {
          const oldest = cache.keys().next().value;
          if (oldest !== undefined) cache.delete(oldest);
        }
        cache.set(host, { icon: found, until: now() + (found ? FOUND_TTL_MS : MISSING_TTL_MS) });
        return found;
      })
      .finally(() => pending.delete(host));
    pending.set(host, search);
    return search;
  }

  return { icon };
}

export type SiteIconService = ReturnType<typeof createSiteIconService>;
