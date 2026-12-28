import { describe, expect, it } from 'vitest';
import {
  appOf,
  type DecryptedItem,
  emptyItemContent,
  formatTotpCode,
  isSiteIconHost,
  loginsForSite,
  matchApp,
  matchesSearch,
  matchSite,
  siteIconHostOf,
  siteOf,
  siteTitle,
  totpCode,
} from '../src/vault/index.ts';

describe('matching sites', () => {
  it('matches the same host best, then the same registrable domain', () => {
    expect(matchSite('https://login.example.com/path', 'https://login.example.com/other')).toBe(2);
    expect(matchSite('example.com', 'https://accounts.example.com/sign-in')).toBe(1);
    expect(matchSite('https://example.co.uk', 'https://shop.example.co.uk')).toBe(1);
    expect(matchSite('example.com', 'https://example.com.evil.net')).toBe(0);
    expect(matchSite('https://a.github.io', 'https://b.github.io')).toBe(0);
  });

  it('never gives an HTTPS login to a page over plain HTTP, but on this machine', () => {
    expect(matchSite('https://example.com', 'http://example.com/login')).toBe(0);
    expect(matchSite('example.com', 'http://login.example.com')).toBe(0);
    expect(matchSite('http://example.com', 'https://example.com')).toBe(2);
    expect(matchSite('localhost:3000', 'http://localhost:3000')).toBe(2);
  });

  it('matches addresses and local names on their exact host and port', () => {
    expect(matchSite('http://192.168.1.1', 'http://192.168.1.1/admin')).toBe(2);
    expect(matchSite('http://192.168.1.1', 'http://192.168.1.2')).toBe(0);
    expect(matchSite('http://localhost:3000', 'http://localhost:3000/x')).toBe(2);
    expect(matchSite('http://localhost:3000', 'http://localhost:4000/x')).toBe(0);
    expect(siteOf('localhost:3000')?.origin).toBe('https://localhost:3000');
  });

  it('ignores what is not the web', () => {
    expect(siteOf('ftp://example.com')).toBeUndefined();
    expect(siteOf('')).toBeUndefined();
    expect(siteOf('android://com.example.app')).toBeUndefined();
  });

  it('lists the logins of a page, exact hosts first, none from the trash', () => {
    const login = (id: string, urls: string[], trashedAt: string | null = null): DecryptedItem => ({
      id,
      vaultId: 'v',
      revision: 0,
      trashedAt,
      createdAt: '',
      updatedAt: '',
      content: { ...emptyItemContent('login'), title: id, urls },
    });
    const items = [
      login('domain', ['example.com']),
      login('host', ['https://app.example.com']),
      login('other', ['other.com']),
      login('trashed', ['app.example.com'], '2026-01-01T00:00:00.000Z'),
    ];
    expect(loginsForSite(items, 'https://app.example.com/sign-in').map(({ id }) => id)).toEqual([
      'host',
      'domain',
    ]);
  });

  it('names a new login after its site', () => {
    expect(siteTitle('https://accounts.github.com/login')).toBe('Github');
  });
});

describe('Android app targets', () => {
  it('reads the package of an androidapp:// address, and only that', () => {
    expect(appOf('androidapp://net.example.app')).toBe('net.example.app');
    expect(appOf(' androidapp://com.example.my_app2 ')).toBe('com.example.my_app2');
    for (const address of [
      'androidapp://example',
      'androidapp://net..app',
      'androidapp://.net.app',
      'androidapp://net.app.',
      'androidapp://net.1app.x',
      'androidapp://net-example.app',
      'androidapp://net.example.class',
      'androidapp://net.example.app/path',
      'androidapp://net.example.app?x=1',
      'androidapp://net.example.app:8080',
      'androidapp://',
      'ANDROIDAPP://net.example.app',
      'android://net.example.app',
      'androidapp:net.example.app',
      'https://net.example.app',
      'net.example.app',
    ]) {
      expect(appOf(address), address).toBeUndefined();
    }
  });

  it('is never a site: siteOf, matching and icons ignore it', () => {
    expect(siteOf('androidapp://net.example.app')).toBeUndefined();
    expect(matchSite('androidapp://net.example.app', 'https://net.example.app')).toBe(0);
    expect(
      siteIconHostOf({ ...emptyItemContent('login'), urls: ['androidapp://net.example.app'] }),
    ).toBeUndefined();
  });

  it('matches a login to an app by one of its addresses', () => {
    const urls = ['https://example.com', 'androidapp://net.example.app'];
    expect(matchApp(urls, 'net.example.app')).toBe(true);
    expect(matchApp(urls, 'net.example.other')).toBe(false);
    expect(matchApp(urls, 'net.example')).toBe(false);
    expect(matchApp(urls, 'net..example')).toBe(false);
    expect(matchApp(['https://net.example.app'], 'net.example.app')).toBe(false);
    expect(matchApp([], 'net.example.app')).toBe(false);
  });

  it('leaves the app-only logins out of a website', () => {
    const login = (id: string, urls: string[]): DecryptedItem => ({
      id,
      vaultId: 'v',
      revision: 0,
      trashedAt: null,
      createdAt: '',
      updatedAt: '',
      content: { ...emptyItemContent('login'), title: id, urls },
    });
    const items = [login('app', ['androidapp://net.example.app']), login('site', ['example.com'])];
    expect(loginsForSite(items, 'https://example.com').map(({ id }) => id)).toEqual(['site']);
    expect(loginsForSite(items, 'https://net.example.app')).toEqual([]);
  });

  it('names a new login of an app after the app, never its address', () => {
    expect(siteTitle('androidapp://net.example.app')).toBe('Example');
    expect(siteTitle('androidapp://com.google.android.gm')).toBe('Gm');
    expect(siteTitle('androidapp://org.my_bank.mobile')).toBe('My bank');
    expect(siteTitle('https://accounts.github.com/login')).toBe('Github');
  });
});

describe('second-factor codes', () => {
  // RFC 6238's test secret ("12345678901234567890"), SHA-1, 6 digits.
  const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

  it("follows RFC 6238's vectors, from a secret or an otpauth URI", () => {
    expect(totpCode(SECRET, 59_000)?.code).toBe('287082');
    expect(totpCode(SECRET.toLowerCase().replace(/(.{4})/g, '$1 '), 1_111_111_109_000)?.code).toBe(
      '081804',
    );
    const uri = `otpauth://totp/Example:ada?secret=${SECRET}&issuer=Example&period=30&digits=6`;
    expect(totpCode(uri, 59_000)).toEqual({ code: '287082', period: 30, remainingMs: 1_000 });
  });

  it('refuses what is no secret', () => {
    expect(totpCode('not a secret!')).toBeUndefined();
    expect(totpCode('otpauth://hotp/x?secret=GEZDGNBV&counter=1')).toBeUndefined();
  });

  it('shows codes in two halves', () => {
    expect(formatTotpCode('123456')).toBe('123 456');
  });
});

describe('searching items', () => {
  it('finds every word, without accents or case', () => {
    const content = {
      ...emptyItemContent('login'),
      title: 'Société Générale',
      username: 'ada',
      urls: ['particuliers.sg.fr'],
    };
    expect(matchesSearch(content, 'societe ada')).toBe(true);
    expect(matchesSearch(content, 'SG.FR')).toBe(true);
    expect(matchesSearch(content, 'grace')).toBe(false);
  });
});

describe('site icons', () => {
  it('are of names on the web only', () => {
    for (const host of ['example.com', 'login.example.co.uk', 'ada.github.io']) {
      expect(isSiteIconHost(host), host).toBe(true);
    }
    for (const host of [
      'localhost',
      'nas.local',
      '192.168.1.1',
      'example.com:8443',
      'EXAMPLE.com',
      'a b.com',
      '',
    ]) {
      expect(isSiteIconHost(host), host).toBe(false);
    }
  });

  it("are a login's first site's", () => {
    const login = emptyItemContent('login');
    expect(
      siteIconHostOf({ ...login, urls: ['https://accounts.example.com/sign-in', 'b.org'] }),
    ).toBe('accounts.example.com');
    expect(siteIconHostOf({ ...login, urls: ['http://127.0.0.1:8080'] })).toBeUndefined();
    expect(siteIconHostOf({ ...login, urls: [] })).toBeUndefined();
    expect(siteIconHostOf(emptyItemContent('card'))).toBeUndefined();
  });
});
