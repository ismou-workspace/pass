import { fetchVaultKey } from '@ismou-workspace/pass-contracts/client';
import {
  type DecryptedItem,
  emptyItemContent,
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
  ActResult,
  FieldKind,
  FillValues,
  FormKind,
  FrameMessage,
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
  Surface,
  VaultChoice,
} from '../shared/protocol';
import { local, preferences, session } from '../shared/storage';
import { assertPasskey, createPasskey, rpIdAllowed } from './authenticator';
import { copy } from './clipboard';
import {
  changeItem,
  changeVaultSettings,
  createItem,
  markUsed,
  refreshVault,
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
    code: withCode && login?.totp ? codeOf(login.totp) : undefined,
  };
}

function codeOf(secret: string): Suggestion['code'] {
  const current = totpCode(secret);
  return current && { value: current.code, until: Date.now() + current.remainingMs };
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
  /** Shown on the page after the one that sent it: not on a later one. */
  carried?: boolean;
  /** What the server didn't take, to try once more. */
  failed?: Extract<NotificationAction, { kind: 'save' | 'update' }>;
}

const passkeyRequests = new Map<string, PendingPasskey>();
const saves = new Map<string, PendingSave>();
/** The answers under way: a second click adds nothing. */
const answering = new Set<string>();
/** A passkey the server didn't take, to try once more. */
const failedPasskeys = new Map<string, Extract<NotificationAction, { kind: 'passkey-save' }>>();

/** Signed out: nothing a page sent is kept. */
export function forgetPending(): void {
  menus.clear();
  saves.clear();
  failedPasskeys.clear();
  for (const pending of passkeyRequests.values()) pending.resolve({ kind: 'fallback' });
  passkeyRequests.clear();
}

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

/** The menu of a token, only asked from its own tab. */
function menuOf(token: string, tabId: number): Menu | undefined {
  const menu = menus.get(token);
  return menu?.frame.tabId === tabId ? menu : undefined;
}

export function isMenuOpen(token: string, tabId: number): boolean {
  return menuOf(token, tabId) !== undefined;
}

export function closeMenu(token: string, tabId: number): void {
  if (menuOf(token, tabId)) menus.delete(token);
}

/** A frame's word to the content script around it, for a token of its own tab. */
export async function relayFrame(
  tabId: number,
  surface: Surface,
  token: string,
  message: FrameMessage,
): Promise<void> {
  if (surface === 'menu') {
    const menu = menuOf(token, tabId);
    if (menu) await tell(tabId, { type: 'frame', surface, token, message }, menu.frame.frameId);
    return;
  }
  // A notification whose request ended may still close itself.
  await tell(tabId, { type: 'frame', surface, token, message }, 0);
}

/** Whether a field's focus should open the menu: something matches it. */
export async function shouldAutoOpen(frame: FrameOf, form: FormKind): Promise<boolean> {
  if (form === 'password-change' || !(await preferences()).showSuggestions) return false;
  const data = await vaultData().catch(() => undefined);
  if (!data) return false;
  switch (form) {
    case 'sign-up':
      return true;
    case 'card':
    case 'identity':
      return live(data).some((item) => item.content.type === form);
    case 'otp':
      return loginsForSite(data.items, frame.url).some((item) => loginOf(item)?.totp);
    default:
      return loginsForSite(data.items, frame.url).length > 0;
  }
}

/** What a menu shows, for its token: the frame it opened in is the browser's word. */
export async function menuState(token: string, tabId: number): Promise<MenuState> {
  const menu = menuOf(token, tabId);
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
  if (signUp && !menu.generated) {
    const language = account.locale === 'fr' ? 'fr' : 'en';
    menu.generated = generate(data.settings.content.generator, language);
  }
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
 * payment frame is filled from that field's own menu). `false`: no field took it.
 */
export async function fillItem(
  tabId: number,
  item: DecryptedItem,
  form: FormKind,
): Promise<boolean> {
  const login = loginOf(item);
  const answer = (await tell(
    tabId,
    {
      type: 'fill',
      values: fillValuesOf(item.content, form),
      sites: login ? login.urls : null,
      focus: true,
    },
    login ? undefined : 0,
  )) as { filled?: boolean } | undefined;
  if (!answer?.filled) return false;
  void markUsed(item);
  return true;
}

/** The popup's "Fill in": the login's one-time code goes to the clipboard, for the page after. */
export async function fillFromPopup(
  tabId: number,
  itemId: string,
): Promise<{ filled: boolean; codeCopied: boolean }> {
  const data = await vaultData();
  const item = data && live(data).find((candidate) => candidate.id === itemId);
  if (!item) return { filled: false, codeCopied: false };
  await touch();
  const { type } = item.content;
  const form = type === 'card' || type === 'identity' ? type : 'sign-in';
  const filled = await fillItem(tabId, item, form);
  const totp = loginOf(item)?.totp;
  const code = filled && totp ? totpCode(totp)?.code : undefined;
  if (code) await copy(code, true);
  return { filled, codeCopied: code !== undefined };
}

/**
 * What a choice of the menu does: fills (the background sends the values to the frame's content
 * script, never to the menu) and copies a login's code, for the next page.
 */
export async function pickFromMenu(token: string, tabId: number, pick: MenuPick): Promise<void> {
  const menu = menuOf(token, tabId);
  if (!menu) throw new Error('This menu ended: open it again.');
  await touch();
  const { frameId, url } = menu.frame;
  const data = await vaultData();
  if (!data) return;
  const origin = new URL(url).origin;
  const fill = (values: FillValues, sites: string[] | null = null) =>
    tell(tabId, { type: 'fill', values, sites, origin, focus: true }, frameId);
  // The frame closes itself, then the menu is gone.
  const close = () => relayFrame(tabId, 'menu', token, { type: 'close' });

  if (pick.kind === 'passkey') {
    const pending = [...passkeyRequests.values()].find(
      (candidate) => candidate.tabId === tabId && candidate.request.kind === 'passkey-get',
    );
    if (pending) await usePasskey(pending, data, pick.itemId, pick.credentialId);
  } else if (pick.kind === 'generated' && menu.generated) {
    const password = menu.generated;
    await fill({ 'new-password': password });
    void changeVaultSettings(data.key, (settings) =>
      rememberGenerated(settings, password, hostOf(url)),
    ).catch(() => {});
  } else if (pick.kind === 'email') {
    const account = await local.get('account');
    const email = data.settings.content.signUpEmail || account?.email || '';
    await fill(menu.field === 'username' ? { email, username: email } : { email });
  } else if (pick.kind === 'item') {
    const item = live(data).find((candidate) => candidate.id === pick.itemId);
    const login = item && loginOf(item);
    // A login fills only its own site's frames: the browser names the frame, not the page.
    if (item && (!login || matchLogin(login, url) > 0)) {
      await fill(fillValuesOf(item.content, menu.form), login ? login.urls : null);
      void markUsed(item);
      const code = login?.totp && menu.form !== 'otp' ? totpCode(login.totp)?.code : undefined;
      if (code) await copy(code, true).catch(() => {});
    }
  }
  await close();
  menus.delete(token);
}

/** "New login" of a menu: a draft of it, which the popup opens on. */
export async function draftNewLogin(token: string, tabId: number): Promise<void> {
  const menu = menuOf(token, tabId);
  const data = menu && (await vaultData());
  const vault = data?.vaults[0];
  const site = menu && siteOf(menu.frame.url);
  if (!data || !vault || !site) return;
  const account = await local.get('account');
  await session.set('draft', {
    vaultId: vault.id,
    content: {
      ...emptyItemContent('login'),
      title: siteTitle(site.origin),
      urls: [site.origin],
      password: generate(data.settings.content.generator, account?.locale === 'fr' ? 'fr' : 'en'),
    },
  });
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
  if (!submission.password || !(await preferences()).offerToSave) return;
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

/** A notification waiting for a tab's new page: a login's, on the one after it was sent only. */
export async function pendingNotification(tabId: number): Promise<{ token: string } | null> {
  await restoreSaves();
  sweep(saves, PENDING_TTL_MS);
  for (const pending of saves.values()) {
    if (pending.tabId !== tabId || pending.carried) continue;
    pending.carried = true;
    await keepSaves();
    return { token: pending.token };
  }
  for (const pending of passkeyRequests.values()) {
    if (pending.tabId !== tabId) continue;
    if (pending.request.kind === 'passkey-get' && pending.request.passkey.conditional) continue;
    return { token: pending.token };
  }
  return null;
}

function choicesOf(data: VaultData): VaultChoice[] {
  return data.vaults.map((vault) => ({
    id: vault.id,
    name: vault.content.name,
    color: vault.content.color,
  }));
}

/** What a notification shows, for its token, asked from its own tab. */
export async function notificationState(token: string, tabId: number): Promise<NotificationState> {
  await restoreSaves();
  sweep(saves, PENDING_TTL_MS);
  const save = saves.get(token)?.tabId === tabId ? saves.get(token) : undefined;
  const passkey =
    passkeyRequests.get(token)?.tabId === tabId ? passkeyRequests.get(token) : undefined;
  if (!save && !passkey) return { status: 'expired' };
  const data = await vaultData().catch(() => undefined);
  // Sent while locked: compared with the vault now that it is open.
  if (save && data && !save.classified) {
    const found = classify(data, save.url, save.submission);
    if (found.skip) {
      saves.delete(token);
      await keepSaves();
      return { status: 'done' };
    }
    save.itemId = found.itemId;
    save.classified = true;
    await keepSaves();
  }
  const kind: NotificationKind = save
    ? save.itemId
      ? 'update'
      : 'save'
    : (passkey?.request.kind ?? 'save');
  const host = hostOf(save ? save.url : (passkey?.origin ?? ''));
  if (!data) return { status: 'locked', kind, host };
  if (save?.failed || failedPasskeys.has(token)) return { status: 'failed', kind };

  if (save) {
    const username = save.submission.username || save.submission.email;
    if (save.itemId) {
      const item = data.items.find((candidate) => candidate.id === save.itemId);
      const login = item && loginOf(item);
      return {
        status: 'ready',
        kind: 'update',
        host,
        username: login?.username || login?.email || username,
        title: item?.content.title ?? host,
      };
    }
    return {
      status: 'ready',
      kind: 'save',
      host,
      username,
      title: siteTitle(save.url),
      vaults: choicesOf(data),
    };
  }
  if (!passkey) return { status: 'expired' };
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
      vaults: choicesOf(data),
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

/** Saves what a page sent; answers the login's title. */
async function saveSubmission(
  save: PendingSave,
  data: VaultData,
  vaultId?: string,
): Promise<string> {
  const { submission } = save;
  const item = data.items.find((candidate) => candidate.id === save.itemId);
  if (item?.content.type === 'login') {
    await changeItem(data.key, item, {
      content: { ...item.content, password: submission.password },
    });
    return item.content.title;
  }
  const target = data.vaults.find((vault) => vault.id === vaultId) ?? data.vaults[0];
  if (!target) throw new Error('No vault.');
  const email = submission.email || (submission.username.includes('@') ? submission.username : '');
  const title = siteTitle(save.url);
  await createItem(data.key, target.id, {
    type: 'login',
    title,
    username: submission.username === email ? '' : submission.username,
    email,
    password: submission.password,
    urls: [siteOf(save.url)?.origin ?? save.url],
  });
  return title;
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

/** Makes the passkey a page asked for, and keeps it: the page gets it once the server has it. */
async function savePasskey(
  pending: PendingPasskey,
  data: VaultData,
  action: Extract<NotificationAction, { kind: 'passkey-save' }>,
): Promise<ActResult> {
  if (pending.request.kind !== 'passkey-create') return { status: 'done' };
  const { passkey: request, rpId } = pending.request;
  // Unlocked from the prompt: the accounts the site already has a passkey for, checked now.
  if (
    passkeysFor(data, rpId).some((existing) =>
      request.excludeCredentials.includes(existing.credentialId),
    )
  ) {
    passkeyRequests.delete(pending.token);
    pending.resolve({
      kind: 'error',
      name: 'InvalidStateError',
      message: 'This account has a passkey in Ismou Pass already.',
    });
    return { status: 'done' };
  }
  const created = await createPasskey({
    rpId,
    rpName: request.rp.name,
    origin: pending.origin,
    challenge: request.challenge,
    user: request.user,
  });
  const existing = data.items.find(
    (item) => item.id === action.itemId && item.content.type === 'login',
  );
  let title: string;
  if (existing && existing.content.type === 'login') {
    title = existing.content.title;
    await changeItem(data.key, existing, {
      content: { ...existing.content, passkeys: [...existing.content.passkeys, created.passkey] },
    });
  } else {
    const vault = data.vaults.find((each) => each.id === action.vaultId) ?? data.vaults[0];
    if (!vault) throw new Error('No vault.');
    title = siteTitle(pending.origin);
    await createItem(data.key, vault.id, {
      type: 'login',
      title,
      username: request.user.name,
      urls: [pending.origin],
      passkeys: [created.passkey],
    });
  }
  passkeyRequests.delete(pending.token);
  pending.resolve({
    kind: 'created',
    credentialId: created.credentialId,
    clientDataJSON: created.clientDataJSON,
    attestationObject: created.attestationObject,
    authenticatorData: created.authenticatorData,
    publicKey: created.publicKey,
  });
  return { status: 'done', toast: { kind: 'passkey', title } };
}

/**
 * What the person answered a notification. What a page sent is forgotten once the server has it
 * (or once it is declined), never before.
 */
export async function act(
  token: string,
  tabId: number,
  action: NotificationAction,
): Promise<ActResult> {
  await restoreSaves();
  sweep(saves, PENDING_TTL_MS);
  const save = saves.get(token)?.tabId === tabId ? saves.get(token) : undefined;
  const passkey =
    passkeyRequests.get(token)?.tabId === tabId ? passkeyRequests.get(token) : undefined;
  if (!save && !passkey) throw new Error('This request ended: nothing was saved.');
  await touch();
  // Closing Pass' prompt for a passkey hands the request to the browser's own WebAuthn.
  if (action.kind === 'dismiss' || action.kind === 'passkey-elsewhere') {
    if (saves.delete(token)) await keepSaves();
    if (passkey) {
      passkeyRequests.delete(token);
      failedPasskeys.delete(token);
      passkey.resolve({ kind: 'fallback' });
    }
    return { status: 'done' };
  }
  const data = await vaultData();
  if (!data) throw new Error('The vault is locked.');
  if (save && action.kind === 'never') {
    saves.delete(token);
    await keepSaves();
    const host = hostOf(save.url);
    await changeVaultSettings(data.key, (settings) => ({
      ...settings,
      neverSave: [...new Set([...settings.neverSave, host])],
    }));
    return { status: 'done', toast: { kind: 'never', title: host } };
  }
  if (passkey && action.kind === 'passkey-use') {
    await usePasskey(passkey, data, action.itemId, action.credentialId);
    return { status: 'done' };
  }
  if (answering.has(token)) return { status: 'done' };
  answering.add(token);
  try {
    // What failed may have been changed elsewhere meanwhile: read again before trying.
    if (action.kind === 'retry') await refreshVault().catch(() => {});
    const current = (await vaultData()) ?? data;
    if (save) {
      const wanted = action.kind === 'retry' ? save.failed : action;
      if (wanted?.kind !== 'save' && wanted?.kind !== 'update') return { status: 'done' };
      try {
        const vaultId = wanted.kind === 'save' ? wanted.vaultId : undefined;
        const title = await saveSubmission(save, current, vaultId);
        saves.delete(token);
        await keepSaves();
        return {
          status: 'done',
          toast: { kind: wanted.kind === 'save' ? 'saved' : 'updated', title },
        };
      } catch {
        // The time to answer starts again.
        Object.assign(save, { failed: wanted, at: Date.now() });
        await keepSaves();
        return { status: 'failed' };
      }
    }
    const wanted = action.kind === 'retry' ? failedPasskeys.get(token) : action;
    if (!passkey || wanted?.kind !== 'passkey-save') return { status: 'done' };
    try {
      const result = await savePasskey(passkey, current, wanted);
      failedPasskeys.delete(token);
      return result;
    } catch {
      failedPasskeys.set(token, wanted);
      return { status: 'failed' };
    }
  } finally {
    answering.delete(token);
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
