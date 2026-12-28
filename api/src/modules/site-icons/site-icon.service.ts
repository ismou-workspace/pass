import { isSiteIconHost } from '@ismou-workspace/pass-contracts/vault';
import {
  fetchFromPublicWeb,
  type Logger,
  PUBLIC_IMAGE_TYPES,
  PublicWebError,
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
  logger?: Logger;
}

const CLIENT = 'Ismou Pass site icons';
const PAGE_MAX_BYTES = 512 * 1024;
const ICON_MAX_BYTES = 256 * 1024;
const FOUND_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** The site answered, with no icon: asked again in a few hours. */
const MISSING_TTL_MS = 6 * 60 * 60 * 1000;
/** The site wasn't reached (a name, a connection, a timeout): it may be back soon. */
const UNREACHED_TTL_MS = 2 * 60 * 1000;
const CACHE_MAX = 5_000;
/** Searches at once: a list asks for all its sites together, the others wait their turn. */
const CONCURRENT_SEARCHES = 8;

/** What a search found: the icon or none, whether the site answered at all, and if not why. */
interface Search {
  icon: SiteIcon | null;
  reached: boolean;
  failure?: string;
}

const answered = (error: unknown) => error instanceof PublicWebError && error.answered;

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
 * Kept in memory a week; a site without one, six hours; a site not reached, two minutes (a
 * server just started, a network hiccup: never hours of letters for it). A few searches at once.
 */
export function createSiteIconService({
  fetchPublic = fetchFromPublicWeb,
  now = Date.now,
  logger,
}: SiteIconServiceOptions = {}) {
  const cache = new Map<string, { icon: SiteIcon | null; until: number }>();
  const pending = new Map<string, Promise<SiteIcon | null>>();
  let running = 0;
  const waiting: (() => void)[] = [];

  async function inTurn<T>(work: () => Promise<T>): Promise<T> {
    while (running >= CONCURRENT_SEARCHES) await new Promise<void>((go) => waiting.push(go));
    running += 1;
    try {
      return await work();
    } finally {
      running -= 1;
      waiting.shift()?.();
    }
  }

  async function image(url: URL): Promise<Search> {
    try {
      const { contentType, body } = await fetchPublic(url.href, {
        accept: 'image/*',
        contentTypes: PUBLIC_IMAGE_TYPES,
        maxBytes: ICON_MAX_BYTES,
        client: CLIENT,
        timeoutMs: 5_000,
      });
      return { icon: body.length > 0 ? { contentType, body } : null, reached: true };
    } catch (error) {
      return { icon: null, reached: answered(error), failure: String(error) };
    }
  }

  async function iconOfHost(host: string): Promise<Search> {
    const home = new URL(`https://${host}/`);
    let reached = false;
    let failure: string | undefined;
    const page = await fetchPublic(home.href, {
      accept: 'text/html',
      contentTypes: new Set(['text/html', 'application/xhtml+xml']),
      maxBytes: PAGE_MAX_BYTES,
      client: CLIENT,
      timeoutMs: 5_000,
    }).catch((error: unknown) => {
      reached = answered(error);
      failure = String(error);
      return undefined;
    });
    if (page) reached = true;
    const candidates = page ? iconLinksOf(page.body.toString('utf8'), page.url) : [];
    candidates.push(new URL('/favicon.ico', page?.url ?? home));
    for (const candidate of candidates.slice(0, 4)) {
      const found = await image(candidate);
      if (found.icon) return found;
      reached ||= found.reached;
      failure ??= found.failure;
    }
    return { icon: null, reached, failure };
  }

  async function find(host: string): Promise<Search> {
    const own = await inTurn(() => iconOfHost(host));
    if (own.icon) return own;
    // `accounts.example.com` has none of its own: `example.com`'s.
    const domain = parse(host, { allowPrivateDomains: true }).domain;
    if (!domain || domain === host) return own;
    const icon = await iconOf(domain);
    return { ...own, icon, reached: own.reached || icon !== null };
  }

  /** A site's icon, `null` when it has none (or `host` is no site of the web). */
  async function iconOf(host: string): Promise<SiteIcon | null> {
    if (!isSiteIconHost(host)) return null;
    const cached = cache.get(host);
    if (cached && cached.until > now()) return cached.icon;
    const searching = pending.get(host);
    if (searching) return searching;
    const search = find(host)
      .then(({ icon, reached, failure }) => {
        if (!reached) logger?.warn({ host, failure }, 'A site was not reached for its icon');
        cache.delete(host);
        if (cache.size >= CACHE_MAX) {
          const oldest = cache.keys().next().value;
          if (oldest !== undefined) cache.delete(oldest);
        }
        const ttl = icon ? FOUND_TTL_MS : reached ? MISSING_TTL_MS : UNREACHED_TTL_MS;
        cache.set(host, { icon, until: now() + ttl });
        return icon;
      })
      .finally(() => pending.delete(host));
    pending.set(host, search);
    return search;
  }

  return { icon: iconOf };
}

export type SiteIconService = ReturnType<typeof createSiteIconService>;
