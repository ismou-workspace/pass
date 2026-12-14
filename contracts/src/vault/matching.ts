import { parse } from 'tldts';
import type { DecryptedItem, ItemContent, LoginContent } from './items.ts';

/** A web address, as matching compares it. */
export interface Site {
  /** `https://login.example.com` (with its port, when it has one). */
  origin: string;
  /** `login.example.com`. */
  hostname: string;
  /** The registrable domain (`example.com`), `null` for an IP address or a local name. */
  domain: string | null;
  /** The domain without its public suffix (`example`): a name for a new login. */
  name: string;
  /** Over HTTPS (or on this machine, where HTTP is no risk). */
  secure: boolean;
}

/**
 * The site of an address people typed or a page's (`example.com`, `https://…`), `undefined` for
 * anything but the web.
 */
export function siteOf(address: string): Site | undefined {
  const value = address.trim();
  if (!value) return undefined;
  let url: URL;
  try {
    // `localhost:3000` has no scheme: only `scheme://` names one.
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined;
  if (!url.hostname) return undefined;
  // Private suffixes too: `a.github.io` and `b.github.io` are different people's sites.
  const parsed = parse(url.hostname, { allowPrivateDomains: true });
  const domain = parsed.isIp ? null : parsed.domain;
  return {
    origin: url.origin,
    secure:
      url.protocol === 'https:' ||
      parsed.isIp === true ||
      url.hostname === 'localhost' ||
      url.hostname.endsWith('.localhost'),
    hostname: url.hostname,
    domain,
    name: parsed.domainWithoutSuffix || url.hostname,
  };
}

function portOf(origin: string): string {
  return new URL(origin).port;
}

/**
 * How well a saved address matches a page: 2 the same host (and port), 1 the same registrable
 * domain (`login.example.com` for `example.com`), 0 not at all (an HTTPS login on an HTTP page
 * included). IP addresses and local names match their exact host only.
 */
export function matchSite(saved: string, page: string | Site): 0 | 1 | 2 {
  const a = siteOf(saved);
  const b = typeof page === 'string' ? siteOf(page) : page;
  if (!a || !b) return 0;
  // A login of an HTTPS site never goes to a page over plain HTTP: anyone on the way reads it.
  if (a.secure && !b.secure) return 0;
  if (a.hostname === b.hostname) return portOf(a.origin) === portOf(b.origin) ? 2 : 0;
  return a.domain && a.domain === b.domain ? 1 : 0;
}

/** How well a login matches a page: its best address. */
export function matchLogin(content: LoginContent, page: string | Site): number {
  let best = 0;
  for (const url of content.urls) best = Math.max(best, matchSite(url, page));
  return best;
}

/** The logins of a page (none in the trash), the best matches first. */
export function loginsForSite(items: readonly DecryptedItem[], page: string): DecryptedItem[] {
  const site = siteOf(page);
  if (!site) return [];
  return items
    .flatMap((item) => {
      if (item.trashedAt || item.content.type !== 'login') return [];
      const score = matchLogin(item.content, site);
      return score > 0 ? [{ item, score }] : [];
    })
    .sort((a, b) => b.score - a.score)
    .map(({ item }) => item);
}

/**
 * Whether a host has an icon on the web to show: a name under a known public suffix
 * (`login.example.com`, `a.github.io`), never an IP address, a port or a local name.
 */
export function isSiteIconHost(host: string): boolean {
  if (host.length > 253 || !/^[a-z0-9.-]+$/.test(host)) return false;
  const parsed = parse(host, { allowPrivateDomains: true });
  return (
    !parsed.isIp &&
    parsed.hostname === host &&
    !!parsed.domain &&
    !!(parsed.isIcann || parsed.isPrivate)
  );
}

/** The host whose icon an item shows: a login's first site's, when it has one on the web. */
export function siteIconHostOf(content: ItemContent): string | undefined {
  if (content.type !== 'login') return undefined;
  for (const url of content.urls) {
    const host = siteOf(url)?.hostname;
    if (host) return isSiteIconHost(host) ? host : undefined;
  }
  return undefined;
}

const APP_SCHEME = 'androidapp://';

/** A segment of a package name: a Java identifier, ASCII, that isn't a reserved word. */
const PACKAGE_SEGMENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

const JAVA_RESERVED_WORDS = new Set([
  'abstract',
  'assert',
  'boolean',
  'break',
  'byte',
  'case',
  'catch',
  'char',
  'class',
  'const',
  'continue',
  'default',
  'do',
  'double',
  'else',
  'enum',
  'extends',
  'final',
  'finally',
  'float',
  'for',
  'goto',
  'if',
  'implements',
  'import',
  'instanceof',
  'int',
  'interface',
  'long',
  'native',
  'new',
  'package',
  'private',
  'protected',
  'public',
  'return',
  'short',
  'static',
  'strictfp',
  'super',
  'switch',
  'synchronized',
  'this',
  'throw',
  'throws',
  'transient',
  'try',
  'void',
  'volatile',
  'while',
  'true',
  'false',
  'null',
  '_',
]);

/** A package name: dot-separated Java identifiers, at least two segments (`net.example.app`). */
function isPackageName(name: string): boolean {
  const segments = name.split('.');
  return (
    segments.length >= 2 &&
    segments.every((segment) => PACKAGE_SEGMENT.test(segment) && !JAVA_RESERVED_WORDS.has(segment))
  );
}

/**
 * The Android app an `androidapp://<package>` address names (the form Bitwarden exports for an app
 * a login signs in to), `undefined` for anything else. An app is never a site: `siteOf` ignores it.
 */
export function appOf(url: string): string | undefined {
  const value = url.trim();
  if (!value.startsWith(APP_SCHEME)) return undefined;
  const name = value.slice(APP_SCHEME.length);
  return isPackageName(name) ? name : undefined;
}

/** Whether one of a login's addresses names the Android app of this package. */
export function matchApp(urls: readonly string[], packageName: string): boolean {
  if (!isPackageName(packageName)) return false;
  return urls.some((url) => appOf(url) === packageName);
}

/** Segments that name no app of their own (`com.example.android`'s `example`). */
const GENERIC_APP_SEGMENTS = new Set(['android', 'app', 'apps', 'client', 'mobile']);

/** An app's name for a new login: `Example` for `net.example.app`. */
function appTitle(packageName: string): string {
  const segments = packageName.split('.');
  const named =
    [...segments].reverse().find((segment) => !GENERIC_APP_SEGMENTS.has(segment.toLowerCase())) ??
    packageName;
  const words = named.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * A title for a new login of an address: `Example` for `login.example.com`, `Example` for the app
 * `androidapp://net.example.app`; the address itself for anything else.
 */
export function siteTitle(address: string): string {
  const packageName = appOf(address);
  if (packageName) return appTitle(packageName);
  const site = siteOf(address);
  if (!site) return address;
  return site.name.charAt(0).toUpperCase() + site.name.slice(1);
}

/** The host a page's address names (`login.example.com`), for showing and for the never-save list. */
export function hostOf(address: string): string {
  return siteOf(address)?.hostname ?? '';
}
