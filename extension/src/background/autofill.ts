import { fetchVaultKey } from '@ismou-workspace/pass-contracts/client';
import {
  type DecryptedItem,
  encodeBase64Url,
  generate,
  hostOf,
  type ItemContent,
  identityName,
  type LoginContent,
  loginsForSite,
  matchLogin,
  randomBytes,
  rememberGenerated,
  siteIconHostOf,
  siteOf,
  siteTitle,
  totpCode,
} from '@ismou-workspace/pass-contracts/vault';
import { tell } from '../shared/messaging';
import type {
  FieldKind,
  FillValues,
  FormKind,
  MenuPick,
  MenuState,
  NotificationAction,
  NotificationKind,
  NotificationState,
  PasskeyCreateRequest,
  PasskeyGetRequest,
  PasskeyResult,
  PasskeySuggestion,
  Submission,
  Suggestion,
} from '../shared/protocol';
import { local, preferences, session } from '../shared/storage';
import { assertPasskey, createPasskey, rpIdAllowed } from './authenticator';
import {
  changeItem,
  changeVaultSettings,
  createItem,
  markUsed,
  touch,
  type VaultData,
  vaultData,
} from './vault';

/** What a page's frame is, as the browser tells it (never as the page says). */
export interface FrameOf {
  tabId: number;
  frameId: number;
  url: string;
}

const MENU_TTL_MS = 10 * 60 * 1000;
/** A submission's notification waits this long for the next page. */
const PENDING_TTL_MS = 3 * 60 * 1000;
/** How long a page's passkey request waits for the person. */
const PASSKEY_TTL_MS = 5 * 60 * 1000;
const SUGGESTIONS_MAX = 12;

const newToken = () => encodeBase64Url(randomBytes(18));

interface Menu {
  frame: FrameOf;
  field: FieldKind;
  form: FormKind;
  at: number;
  /** The password offered to a sign-up, the same while the menu is open. */
  generated?: string;
}

const menus = new Map<string, Menu>();

function sweep<T extends { at: number }>(map: Map<string, T>, ttl: number): void {
  for (const [token, entry] of map) if (Date.now() - entry.at > ttl) map.delete(token);
}

function live(data: VaultData): DecryptedItem[] {
  return data.items.filter((item) => item.trashedAt === null);
}

function loginOf(item: DecryptedItem): LoginContent | undefined {
  return item.content.type === 'login' ? item.content : undefined;
}

function suggestionOf(item: DecryptedItem, withCode = false): Suggestion {
  const content = item.content;
  const login = loginOf(item);
  const site = login?.urls.map(siteOf).find(Boolean);
  const subtitle =
    content.type === 'login'
      ? content.username || content.email
      : content.type === 'card'
        ? content.number
          ? `•••• ${content.number.replace(/\D/g, '').slice(-4)}`
          : content.holder
        : content.type === 'identity'
          ? identityName(content) || content.email
          : '';
  return {
    itemId: item.id,
    type: content.type,
    title: content.title || site?.name || '',
    subtitle,
    markName: site?.name || content.title,
    iconHost: siteIconHostOf(content),
    code: withCode && login?.totp ? totpCode(login.totp)?.code : undefined,
  };
}

/** The passkey request waiting on a tab (a conditional one shows in the menu). */
interface PendingPasskey {
  token: string;
  tabId: number;
  at: number;
  origin: string;
  request:
    | { kind: 'passkey-create'; passkey: PasskeyCreateRequest; rpId: string }
    | { kind: 'passkey-get'; passkey: PasskeyGetRequest; rpId: string };
  resolve: (result: PasskeyResult) => void;
}

interface PendingSave {
  token: string;
  tabId: number;
  at: number;
  url: string;
  submission: Submission;
  /** A login of the site this submission changes, when it does. */
  itemId?: string;
  /** Compared with the vault (it was locked when the page sent it, otherwise). */
  classified: boolean;
}

const passkeyRequests = new Map<string, PendingPasskey>();
const saves = new Map<string, PendingSave>();

function passkeysFor(data: VaultData, rpId: string, allowed: string[] = []): PasskeySuggestion[] {
  return live(data).flatMap((item) =>
    (loginOf(item)?.passkeys ?? [])
      .filter(
        (passkey) =>
          passkey.rpId === rpId && (allowed.length === 0 || allowed.includes(passkey.credentialId)),
      )
      .map((passkey) => ({
        itemId: item.id,
        credentialId: passkey.credentialId,
        userName: passkey.userName || passkey.userDisplayName,
        title: item.content.title,
      })),
  );
}

/** The menu a field's icon opens: a token naming the frame and the field. */
export function openMenu(frame: FrameOf, field: FieldKind, form: FormKind): { token: string } {
  sweep(menus, MENU_TTL_MS);
  const token = newToken();
  menus.set(token, { frame, field, form, at: Date.now() });
  return { token };
}

export function isMenuOpen(token: string): boolean {
  return menus.has(token);
}

export function closeMenu(token: string): void {
  menus.delete(token);
}

/** Whether a sign-in field's focus should open the menu: something matches. */
export async function shouldAutoOpen(frame: FrameOf, form: FormKind): Promise<boolean> {
  if (form !== 'sign-in' || !(await preferences()).openOnFocus) return false;
  const data = await vaultData().catch(() => undefined);
  return data ? loginsForSite(data.items, frame.url).length > 0 : false;
}

/** What a menu shows, for its token: the frame it opened in is the browser's word. */
export async function menuState(token: string): Promise<MenuState> {
  const menu = menus.get(token);
  if (!menu) return { status: 'expired' };
  const account = await local.get('account');
  if (!account) return { status: 'signed-out' };
  const data = await vaultData().catch(() => undefined);
  if (!data) {
    const record = await fetchVaultKey().catch(() => undefined);
    return record === null
      ? { status: 'no-vault', passUrl: account.passUrl }
      : { status: 'locked', pin: (await local.get('pin')) !== undefined };
  }
  if (data.vaults.length === 0) return { status: 'no-vault', passUrl: account.passUrl };
  const { url } = menu.frame;
  let suggestions: Suggestion[];
  switch (menu.form) {
    case 'card':
      suggestions = live(data)
        .filter((item) => item.content.type === 'card')
        .map((item) => suggestionOf(item));
      break;
    case 'identity':
      suggestions = live(data)
        .filter((item) => item.content.type === 'identity')
        .map((item) => suggestionOf(item));
      break;
    case 'otp':
      suggestions = loginsForSite(data.items, url)
        .filter((item) => loginOf(item)?.totp)
        .map((item) => suggestionOf(item, true));
      break;
    default:
      suggestions = loginsForSite(data.items, url).map((item) => suggestionOf(item));
  }
  const signUp = menu.form === 'sign-up';
  if (signUp && !menu.generated) menu.generated = generate(data.settings.content.generator);
  const conditional = [...passkeyRequests.values()].find(
    (pending) =>
      pending.tabId === menu.frame.tabId &&
      pending.request.kind === 'passkey-get' &&
      pending.request.passkey.conditional,
  );
  return {
    status: 'ready',
    form: menu.form,
    field: menu.field,
    host: hostOf(url),
    passUrl: account.passUrl,
    suggestions: suggestions.slice(0, SUGGESTIONS_MAX),
    generated: signUp ? menu.generated : undefined,
    signUpEmail: signUp ? data.settings.content.signUpEmail || account.email : undefined,
    passkeys:
      conditional && conditional.request.kind === 'passkey-get'
        ? passkeysFor(data, conditional.request.rpId, conditional.request.passkey.allowCredentials)
        : [],
    siteIcons: data.settings.content.siteIcons,
  };
}

/** The values an item fills in. */
export function fillValuesOf(content: ItemContent, form: FormKind): FillValues {
  switch (content.type) {
    case 'login': {
      const code = content.totp ? totpCode(content.totp)?.code : undefined;
      const values: FillValues = {
        username: content.username || content.email,
        email: content.email || content.username,
        password: content.password,
      };
      if (form === 'otp' && code) return { otp: code };
      if (form === 'sign-up') values['new-password'] = content.password;
      return values;
    }
    case 'card': {
      const year = content.expiryYear;
      return {
        'cc-name': content.holder,
        'cc-number': content.number.replace(/\s/g, ''),
        'cc-exp': content.expiryMonth && year ? `${content.expiryMonth}/${year.slice(-2)}` : '',
        'cc-exp-month': content.expiryMonth,
        'cc-exp-year': year,
        'cc-csc': content.code,
      };
    }
    case 'identity':
      return {
        'given-name': content.firstName,
        'additional-name': content.middleName,
        'family-name': content.lastName,
        name: identityName(content),
        email: content.email,
        tel: content.phone,
        organization: content.company,
        'address-line1': content.address1,
        'address-line2': content.address2,
        'address-level2': content.city,
        'address-level1': content.state,
        'postal-code': content.postalCode,
        country: content.country,
      };
    case 'note':
      return {};
  }
}

/**
 * Fills an item into a tab from the popup: a login into the frames of its own site; a card or an
 * identity into the page itself only (a frame of another site, an ad, gets nothing: a card in a
 * payment frame is filled from that field's own menu).
 */
export async function fillItem(tabId: number, item: DecryptedItem, form: FormKind): Promise<void> {
  const login = loginOf(item);
  await tell(
    tabId,
    {
      type: 'fill',
      values: fillValuesOf(item.content, form),
      sites: login ? login.urls : null,
      focus: true,
    },
    login ? undefined : 0,
  );
  void markUsed(item);
}

/**
 * What a choice of the menu does: fills (the background sends the values to the frame's content
 * script, never to the menu), and answers what to copy (a login's code, for the next page).
 */
export async function pickFromMenu(token: string, pick: MenuPick): Promise<{ copy?: string }> {
  const menu = menus.get(token);
  if (!menu) throw new Error('This menu ended: open it again.');
  menus.delete(token);
  await touch();
  const { tabId, frameId, url } = menu.frame;
  const data = await vaultData();
  if (!data) return {};

  if (pick.kind === 'passkey') {
    const pending = [...passkeyRequests.values()].find(
      (candidate) => candidate.tabId === tabId && candidate.request.kind === 'passkey-get',
    );
    if (pending) await usePasskey(pending, data, pick.itemId, pick.credentialId);
    return {};
  }
  if (pick.kind === 'generated' && menu.generated) {
    const password = menu.generated;
    await tell(
      tabId,
      { type: 'fill', values: { 'new-password': password }, sites: null, focus: true },
      frameId,
    );
    void changeVaultSettings(data.key, (settings) =>
      rememberGenerated(settings, password, hostOf(url)),
    ).catch(() => {});
    return {};
  }
  if (pick.kind === 'email') {
    const account = await local.get('account');
    const email = data.settings.content.signUpEmail || account?.email || '';
    const values: FillValues = { email };
    if (menu.field === 'username') values.username = email;
    await tell(tabId, { type: 'fill', values, sites: null, focus: true }, frameId);
    return {};
  }
  if (pick.kind !== 'item') return {};
  const item = data.items.find((candidate) => candidate.id === pick.itemId);
  if (!item) return {};
  const login = loginOf(item);
  // A login fills only its own site's frames: the browser names the frame, not the page.
  if (login && matchLogin(login, url) === 0) return {};
  await tell(
    tabId,
    {
      type: 'fill',
      values: fillValuesOf(item.content, menu.form),
      sites: login ? login.urls : null,
      focus: true,
    },
    frameId,
  );
  void markUsed(item);
  const code = login?.totp && menu.form !== 'otp' ? totpCode(login.totp)?.code : undefined;
  return code ? { copy: code } : {};
}

/** The best login of the page, filled (the keyboard shortcut). */
export async function fillBest(tabId: number, url: string): Promise<boolean> {
  const data = await vaultData();
  const best = data ? loginsForSite(data.items, url)[0] : undefined;
  if (!best) return false;
  await touch();
  await fillItem(tabId, best, 'sign-in');
  return true;
}

function sameIdentifier(login: LoginContent, submission: Submission): boolean {
  const given = [submission.username, submission.email]
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  if (given.length === 0) return false;
  const known = [login.username, login.email].map((value) => value.trim().toLowerCase());
  return given.some((value) => known.includes(value));
}

/**
 * What a submission is to the vault: `skip` when Pass knows it already (or the site was set
 * aside), else a new login, or the login of the site whose password it changes.
 */
export function classify(
  data: VaultData,
  url: string,
  submission: Submission,
): { skip: true } | { skip: false; itemId?: string } {
  if (data.settings.content.neverSave.includes(hostOf(url))) return { skip: true };
  const logins = loginsForSite(data.items, url);
  const previous = submission.previousPassword;
  const changed = previous
    ? logins.find((item) => loginOf(item)?.password === previous)
    : logins.find((item) => {
        const login = loginOf(item);
        return login !== undefined && sameIdentifier(login, submission);
      });
  if (changed) {
    return loginOf(changed)?.password === submission.password
      ? { skip: true }
      : { skip: false, itemId: changed.id };
  }
  if (logins.some((item) => loginOf(item)?.password === submission.password)) {
    return { skip: true };
  }
  return { skip: false };
}

/**
 * A page sent a login: Pass offers to save it (new), or to change a saved one's password; nothing
 * when it knows it already, or the site was set aside. Locked, it asks once unlocked.
 */
export async function captured(frame: FrameOf, submission: Submission): Promise<void> {
  if (!submission.password) return;
  if (!(await local.get('account')) || !hostOf(frame.url)) return;
  const data = await vaultData().catch(() => undefined);
  let itemId: string | undefined;
  if (data) {
    const found = classify(data, frame.url, submission);
    if (found.skip) return;
    itemId = found.itemId;
  }
  await restoreSaves();
  sweep(saves, PENDING_TTL_MS);
  for (const [token, pending] of saves) if (pending.tabId === frame.tabId) saves.delete(token);
  const token = newToken();
  saves.set(token, {
    token,
    tabId: frame.tabId,
    at: Date.now(),
    url: frame.url,
    submission,
    itemId,
    classified: data !== undefined,
  });
  await keepSaves();
  await tell(frame.tabId, { type: 'show-notification', token }, 0);
}

/** A notification waiting for a tab's new page. */
export async function pendingNotification(tabId: number): Promise<{ token: string } | null> {
  await restoreSaves();
  sweep(saves, PENDING_TTL_MS);
  for (const pending of [...saves.values(), ...passkeyRequests.values()]) {
    if (pending.tabId !== tabId) continue;
    if (
      'request' in pending &&
      pending.request.kind === 'passkey-get' &&
      pending.request.passkey.conditional
    ) {
      continue;
    }
    return { token: pending.token };
  }
  return null;
}

/** What a notification shows, for its token. */
export async function notificationState(token: string): Promise<NotificationState> {
  await restoreSaves();
  const save = saves.get(token);
  const passkey = passkeyRequests.get(token);
  if (!save && !passkey) return { status: 'expired' };
  const unlocked = await vaultData().catch(() => undefined);
  // Sent while locked: compared with the vault now that it is open.
  if (save && unlocked && !save.classified) {
    const found = classify(unlocked, save.url, save.submission);
    if (found.skip) {
      saves.delete(token);
      return { status: 'expired' };
    }
    save.itemId = found.itemId;
    save.classified = true;
  }
  const kind: NotificationKind = save
    ? save.itemId
      ? 'update'
      : 'save'
    : (passkey?.request.kind ?? 'save');
  const data = unlocked;
  if (!data) return { status: 'locked', kind };

  if (save) {
    const host = hostOf(save.url);
    const username = save.submission.username || save.submission.email;
    if (save.itemId) {
      const item = data.items.find((candidate) => candidate.id === save.itemId);
      return {
        status: 'ready',
        kind: 'update',
        host,
        username,
        title: item?.content.title ?? host,
      };
    }
    return {
      status: 'ready',
      kind: 'save',
      host,
      username,
      title: siteTitle(save.url),
      vaults: data.vaults.map((vault) => ({
        id: vault.id,
        name: vault.content.name,
        color: vault.content.color,
      })),
    };
  }
  if (!passkey) return { status: 'expired' };
  const host = hostOf(passkey.origin);
  if (passkey.request.kind === 'passkey-create') {
    return {
      status: 'ready',
      kind: 'passkey-create',
      host,
      rpId: passkey.request.rpId,
      userName: passkey.request.passkey.user.name,
      logins: loginsForSite(data.items, passkey.origin).map((item) => ({
        itemId: item.id,
        title: item.content.title,
        subtitle: loginOf(item)?.username || loginOf(item)?.email || '',
      })),
    };
  }
  return {
    status: 'ready',
    kind: 'passkey-get',
    host,
    rpId: passkey.request.rpId,
    passkeys: passkeysFor(data, passkey.request.rpId, passkey.request.passkey.allowCredentials),
  };
}

async function saveSubmission(save: PendingSave, data: VaultData, vaultId?: string): Promise<void> {
  const { submission } = save;
  if (save.itemId) {
    const item = data.items.find((candidate) => candidate.id === save.itemId);
    if (item?.content.type === 'login') {
      await changeItem(data.key, item, {
        content: { ...item.content, password: submission.password },
      });
    }
    return;
  }
  const target = data.vaults.find((vault) => vault.id === vaultId) ?? data.vaults[0];
  if (!target) return;
  const email = submission.email || (submission.username.includes('@') ? submission.username : '');
  await createItem(data.key, target.id, {
    type: 'login',
    title: siteTitle(save.url),
    username: submission.username === email ? '' : submission.username,
    email,
    password: submission.password,
    urls: [siteOf(save.url)?.origin ?? save.url],
  });
}

async function usePasskey(
  pending: PendingPasskey,
  data: VaultData,
  itemId: string,
  credentialId: string,
): Promise<void> {
  const item = data.items.find((candidate) => candidate.id === itemId);
  const passkey = loginOf(item ?? ({} as DecryptedItem))?.passkeys.find(
    (candidate) => candidate.credentialId === credentialId,
  );
  if (!item || !passkey || pending.request.kind !== 'passkey-get') return;
  if (passkey.rpId !== pending.request.rpId) return;
  const asserted = await assertPasskey(passkey, {
    origin: pending.origin,
    challenge: pending.request.passkey.challenge,
  });
  passkeyRequests.delete(pending.token);
  pending.resolve({ kind: 'asserted', ...asserted });
}

/** What the person answered a notification. */
export async function act(token: string, action: NotificationAction): Promise<void> {
  await restoreSaves();
  const save = saves.get(token);
  const passkey = passkeyRequests.get(token);
  if (!save && !passkey) throw new Error('This request ended: nothing was saved.');
  await touch();
  // Closing Pass' prompt for a passkey hands the request to the browser's own WebAuthn.
  if (action.kind === 'dismiss' || action.kind === 'passkey-elsewhere') {
    if (saves.delete(token)) await keepSaves();
    if (passkey) {
      passkeyRequests.delete(token);
      passkey.resolve({ kind: 'fallback' });
    }
    return;
  }
  const data = await vaultData();
  if (!data) throw new Error('The vault is locked.');
  if (save) {
    saves.delete(token);
    await keepSaves();
    if (action.kind === 'never') {
      const host = hostOf(save.url);
      await changeVaultSettings(data.key, (settings) => ({
        ...settings,
        neverSave: [...new Set([...settings.neverSave, host])],
      }));
      return;
    }
    if (action.kind === 'save' || action.kind === 'update') {
      await saveSubmission(save, data, action.kind === 'save' ? action.vaultId : undefined);
    }
    return;
  }
  if (!passkey) return;
  if (action.kind === 'passkey-use') {
    await usePasskey(passkey, data, action.itemId, action.credentialId);
    return;
  }
  if (action.kind === 'passkey-save' && passkey.request.kind === 'passkey-create') {
    const request = passkey.request.passkey;
    // Unlocked from the prompt: the accounts the site already has a passkey for, checked now.
    const excluded = passkeysFor(data, passkey.request.rpId).some((existing) =>
      request.excludeCredentials.includes(existing.credentialId),
    );
    if (excluded) {
      passkeyRequests.delete(token);
      passkey.resolve({
        kind: 'error',
        name: 'InvalidStateError',
        message: 'This account has a passkey in Ismou Pass already.',
      });
      return;
    }
    const created = await createPasskey({
      rpId: passkey.request.rpId,
      rpName: request.rp.name,
      origin: passkey.origin,
      challenge: request.challenge,
      user: request.user,
    });
    const existing = action.itemId
      ? data.items.find((item) => item.id === action.itemId && item.content.type === 'login')
      : undefined;
    if (existing && existing.content.type === 'login') {
      await changeItem(data.key, existing, {
        content: { ...existing.content, passkeys: [...existing.content.passkeys, created.passkey] },
      });
    } else {
      const vault = data.vaults[0];
      if (!vault) throw new Error('No vault.');
      await createItem(data.key, vault.id, {
        type: 'login',
        title: siteTitle(passkey.origin),
        username: request.user.name,
        urls: [passkey.origin],
        passkeys: [created.passkey],
      });
    }
    passkeyRequests.delete(token);
    passkey.resolve({
      kind: 'created',
      credentialId: created.credentialId,
      clientDataJSON: created.clientDataJSON,
      attestationObject: created.attestationObject,
      authenticatorData: created.authenticatorData,
      publicKey: created.publicKey,
    });
  }
}

/** Waits for the person's answer to a passkey request, or gives it to the browser in time. */
function waitForPerson(
  frame: FrameOf,
  origin: string,
  request: PendingPasskey['request'],
  notify: boolean,
): Promise<PasskeyResult> {
  return new Promise((resolve) => {
    const token = newToken();
    for (const [other, pending] of passkeyRequests) {
      if (pending.tabId === frame.tabId) {
        passkeyRequests.delete(other);
        pending.resolve({
          kind: 'error',
          name: 'AbortError',
          message: 'Another request replaced it.',
        });
      }
    }
    passkeyRequests.set(token, {
      token,
      tabId: frame.tabId,
      at: Date.now(),
      origin,
      request,
      resolve,
    });
    setTimeout(() => {
      if (passkeyRequests.delete(token)) resolve({ kind: 'fallback' });
    }, PASSKEY_TTL_MS);
    if (notify) void tell(frame.tabId, { type: 'show-notification', token }, 0);
  });
}

/** The origin a request may speak for: the frame's own, as the browser names it. */
function originOf(frame: FrameOf, claimed: string): string | undefined {
  try {
    const origin = new URL(frame.url).origin;
    return origin === claimed ? origin : undefined;
  } catch {
    return undefined;
  }
}

/** A page asks to make a passkey: Pass offers to keep it, else the browser's own WebAuthn runs. */
export async function passkeyCreate(
  frame: FrameOf,
  request: PasskeyCreateRequest,
): Promise<PasskeyResult> {
  const origin = originOf(frame, request.origin);
  if (!origin || !(await local.get('account'))) return { kind: 'fallback' };
  const rpId = request.rp.id ?? new URL(origin).hostname;
  if (!rpIdAllowed(rpId, origin) || !request.algorithms.includes(-7)) return { kind: 'fallback' };
  const data = await vaultData().catch(() => undefined);
  if (
    data &&
    passkeysFor(data, rpId).some((passkey) =>
      request.excludeCredentials.includes(passkey.credentialId),
    )
  ) {
    return {
      kind: 'error',
      name: 'InvalidStateError',
      message: 'This account has a passkey in Ismou Pass already.',
    };
  }
  return waitForPerson(frame, origin, { kind: 'passkey-create', passkey: request, rpId }, true);
}

/** A page asks for a passkey: Pass offers its own, else the browser's own WebAuthn runs. */
export async function passkeyGet(
  frame: FrameOf,
  request: PasskeyGetRequest,
): Promise<PasskeyResult> {
  const origin = originOf(frame, request.origin);
  if (!origin || !(await local.get('account'))) return { kind: 'fallback' };
  const rpId = request.rpId ?? new URL(origin).hostname;
  if (!rpIdAllowed(rpId, origin)) return { kind: 'fallback' };
  const data = await vaultData().catch(() => undefined);
  // Unlocked without a passkey for the site: nothing for Pass to offer. Locked, a request the page
  // makes on its own (conditional) can't tell: the browser's own takes it.
  if (data && passkeysFor(data, rpId, request.allowCredentials).length === 0) {
    return { kind: 'fallback' };
  }
  if (!data && request.conditional) return { kind: 'fallback' };
  return waitForPerson(
    frame,
    origin,
    { kind: 'passkey-get', passkey: request, rpId },
    !request.conditional,
  );
}

/** A tab's page went: its passkey requests end with it (never answered for the next page). */
export function tabGone(tabId: number): void {
  for (const [token, pending] of passkeyRequests) {
    if (pending.tabId === tabId) {
      passkeyRequests.delete(token);
      pending.resolve({ kind: 'error', name: 'AbortError', message: 'The page went.' });
    }
  }
}

/**
 * The submissions waiting for an answer, kept in the session storage too: the background sleeps
 * between events (Manifest V3) and forgets what it held in memory.
 */
async function keepSaves(): Promise<void> {
  await session.set('saves', Object.fromEntries(saves));
}

async function restoreSaves(): Promise<void> {
  if (saves.size > 0) return;
  const kept = (await session.get('saves')) as Record<string, PendingSave> | undefined;
  for (const [token, pending] of Object.entries(kept ?? {})) saves.set(token, pending);
}
