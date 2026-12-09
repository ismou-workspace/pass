import { DEFAULT_SETTINGS, emptyItemContent } from '@ismou-workspace/pass-contracts/vault';
import { untranslated } from '@ismou-workspace/translations';
import { describe, expect, it } from 'vitest';
import { classify, fillValuesOf } from '../src/background/autofill';
import { idTokenClaims, normalizeCoreUrl } from '../src/background/oauth';
import type { VaultData } from '../src/background/vault';
import { en } from '../src/translations/en';
import { fr } from '../src/translations/fr';

describe('what an item fills', () => {
  it('a login: its identifier where either is asked, its password; a sign-up’s new one', () => {
    const login = { ...emptyItemContent('login'), email: 'ada@example.com', password: 'pw' };
    expect(fillValuesOf(login, 'sign-in')).toEqual({
      username: 'ada@example.com',
      email: 'ada@example.com',
      password: 'pw',
    });
    expect(fillValuesOf(login, 'sign-up')['new-password']).toBe('pw');
  });

  it('a login’s current code, in a code field', () => {
    const login = { ...emptyItemContent('login'), totp: 'JBSWY3DPEHPK3PXP' };
    expect(fillValuesOf(login, 'otp').otp).toMatch(/^\d{6}$/);
  });

  it('a card, its expiry both ways', () => {
    const card = {
      ...emptyItemContent('card'),
      number: '4111 1111 1111 1111',
      expiryMonth: '03',
      expiryYear: '2029',
    };
    expect(fillValuesOf(card, 'card')).toMatchObject({
      'cc-number': '4111111111111111',
      'cc-exp': '03/29',
      'cc-exp-month': '03',
      'cc-exp-year': '2029',
    });
  });
});

describe('signing in', () => {
  it('reads the address people type', () => {
    expect(normalizeCoreUrl('ismou.example.com/')).toBe('https://ismou.example.com');
    expect(normalizeCoreUrl('http://localhost:5173')).toBe('http://localhost:5173');
    expect(() => normalizeCoreUrl('http://ismou.example.com')).toThrow();
  });

  it('reads the ID token’s claims, accents included', () => {
    const payload = btoa(
      String.fromCharCode(...new TextEncoder().encode('{"sub":"1","name":"Zoé"}')),
    )
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    expect(idTokenClaims(`x.${payload}.y`)).toEqual({ sub: '1', name: 'Zoé' });
  });
});

describe('translations', () => {
  it('translates every text into French', () => {
    expect(untranslated(en, fr)).toEqual([]);
  });
});

describe('what a page sent', () => {
  const login = (id: string, username: string, password: string) => ({
    id,
    vaultId: 'v',
    revision: 0,
    trashedAt: null,
    createdAt: '',
    updatedAt: '',
    content: { ...emptyItemContent('login'), username, password, urls: ['https://example.com'] },
  });
  const data = (neverSave: string[] = []) =>
    ({
      key: {} as CryptoKey,
      vaults: [],
      settings: { revision: 0, content: { ...DEFAULT_SETTINGS, neverSave } },
      items: [login('a', 'ada', 'old')],
    }) as VaultData;
  const sent = (username: string, password: string, previousPassword = '') => ({
    form: 'sign-in' as const,
    username,
    email: '',
    password,
    previousPassword,
  });
  const URL = 'https://login.example.com/';

  it('is nothing new when Pass knows it, or the site was set aside', () => {
    expect(classify(data(), URL, sent('ada', 'old'))).toEqual({ skip: true });
    expect(classify(data(['login.example.com']), URL, sent('grace', 'pw'))).toEqual({ skip: true });
  });

  it('changes a known login’s password, found by its name or its previous password', () => {
    expect(classify(data(), URL, sent('ADA', 'new'))).toEqual({ skip: false, itemId: 'a' });
    expect(classify(data(), URL, sent('', 'new', 'old'))).toEqual({ skip: false, itemId: 'a' });
  });

  it('is a new login otherwise', () => {
    expect(classify(data(), URL, sent('grace', 'pw'))).toEqual({ skip: false });
    expect(classify(data(), 'https://other.com/', sent('ada', 'old'))).toEqual({ skip: false });
  });
});
