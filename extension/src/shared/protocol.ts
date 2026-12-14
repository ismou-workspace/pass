import type { ItemType } from '@ismou-workspace/pass-contracts/vault';
import type { IconMark } from './icon-mark';

/*
 * What the extension's parts tell each other. The background holds the account, the vault key
 * and the decrypted vault; pages (the popup, the in-page frames) and content scripts ask it.
 * Secrets go to a content script only to be filled in, never to a page's own scripts.
 */

/** What a field of a page is for. */
export type FieldKind =
  | 'username'
  | 'email'
  | 'password'
  | 'new-password'
  | 'otp'
  | 'cc-name'
  | 'cc-number'
  | 'cc-exp'
  | 'cc-exp-month'
  | 'cc-exp-year'
  | 'cc-csc'
  | 'given-name'
  | 'additional-name'
  | 'family-name'
  | 'name'
  | 'tel'
  | 'organization'
  | 'address-line1'
  | 'address-line2'
  | 'address-level2'
  | 'address-level1'
  | 'postal-code'
  | 'country';

/** What a form of a page is for. */
export type FormKind = 'sign-in' | 'sign-up' | 'password-change' | 'otp' | 'card' | 'identity';

/** Values to fill, by what the fields are for. */
export type FillValues = Partial<Record<FieldKind, string>>;

/** One choice of the suggestion menu: never its secrets, only what names it. */
export interface Suggestion {
  itemId: string;
  type: ItemType;
  title: string;
  subtitle: string;
  /** For a login: the site's name, its letter mark's. */
  markName: string;
  /** For a login: the host whose icon it shows. */
  iconHost?: string;
  /** For a code field: the code now. */
  code?: string;
}

export interface PasskeySuggestion {
  itemId: string;
  credentialId: string;
  userName: string;
  title: string;
}

/** What the suggestion menu shows. */
export type MenuState =
  | { status: 'expired' }
  | { status: 'signed-out' }
  | { status: 'no-vault'; passUrl: string }
  /** `pin`: this browser has one, typed right in the menu. */
  | { status: 'locked'; pin: boolean }
  | {
      status: 'ready';
      form: FormKind;
      field: FieldKind;
      /** The page's host: `accounts.example.com`. */
      host: string;
      passUrl: string;
      suggestions: Suggestion[];
      /** Sign-ups: a password made for it. */
      generated?: string;
      /** Sign-ups: the email to give. */
      signUpEmail?: string;
      /** The page asked for a passkey (`mediation: conditional`): those of the site. */
      passkeys: PasskeySuggestion[];
      /** The settings show sites' icons. */
      siteIcons: boolean;
    };

export type MenuPick =
  | { kind: 'item'; itemId: string }
  | { kind: 'generated' }
  | { kind: 'email' }
  | { kind: 'passkey'; itemId: string; credentialId: string };

/** A login a page sent: what its form held. */
export interface Submission {
  form: FormKind;
  username: string;
  email: string;
  password: string;
  /** The current password of a password change. */
  previousPassword: string;
}

/** What the notification at the top right asks. */
export type NotificationState =
  | { status: 'expired' }
  | { status: 'locked'; kind: NotificationKind }
  | {
      status: 'ready';
      kind: 'save';
      host: string;
      username: string;
      title: string;
      vaults: { id: string; name: string; color: string }[];
    }
  | { status: 'ready'; kind: 'update'; host: string; username: string; title: string }
  | {
      status: 'ready';
      kind: 'passkey-create';
      host: string;
      rpId: string;
      userName: string;
      /** The site's logins a passkey may join. */
      logins: { itemId: string; title: string; subtitle: string }[];
    }
  | {
      status: 'ready';
      kind: 'passkey-get';
      host: string;
      rpId: string;
      passkeys: PasskeySuggestion[];
    };

export type NotificationKind = 'save' | 'update' | 'passkey-create' | 'passkey-get';

export type NotificationAction =
  | { kind: 'save'; vaultId?: string }
  | { kind: 'update' }
  | { kind: 'dismiss' }
  | { kind: 'never' }
  | { kind: 'passkey-save'; itemId?: string }
  | { kind: 'passkey-use'; itemId: string; credentialId: string }
  /** The browser's own WebAuthn (a security key, a phone). */
  | { kind: 'passkey-elsewhere' };

/** A passkey request a page made, as the page's world passes it on (binary as base64url). */
export interface PasskeyCreateRequest {
  rp: { id?: string; name: string };
  user: { id: string; name: string; displayName: string };
  challenge: string;
  algorithms: number[];
  excludeCredentials: string[];
  /** The page's own origin: checked against the frame's, which the browser gives. */
  origin: string;
}

export interface PasskeyGetRequest {
  rpId?: string;
  challenge: string;
  allowCredentials: string[];
  conditional: boolean;
  origin: string;
}

/** What a passkey request answers: a credential, or the browser's own WebAuthn to run. */
export type PasskeyResult =
  | { kind: 'fallback' }
  | { kind: 'error'; name: string; message: string }
  | {
      kind: 'created';
      credentialId: string;
      clientDataJSON: string;
      attestationObject: string;
      authenticatorData: string;
      publicKey: string;
    }
  | {
      kind: 'asserted';
      credentialId: string;
      clientDataJSON: string;
      authenticatorData: string;
      signature: string;
      userHandle: string;
    };

export interface Status {
  signedIn: boolean;
  email?: string;
  passUrl?: string;
  locale?: string;
}

/** What the background answers, by request. */
export interface Requests {
  status: { request: Record<string, never>; response: Status };
  'sign-in': { request: { coreUrl: string }; response: Status };
  'sign-out': { request: Record<string, never>; response: null };
  session: { request: Record<string, never>; response: { passUrl: string; token: string } };
  'renew-session': {
    request: { token: string };
    response: { passUrl: string; token: string };
  };
  lock: { request: Record<string, never>; response: null };
  activity: { request: Record<string, never>; response: null };
  /** An open frame keeps the background awake (it holds what the frame answers). */
  ping: { request: Record<string, never>; response: null };
  'refresh-vault': { request: Record<string, never>; response: null };
  'fill-item': { request: { tabId: number; itemId: string }; response: { filled: boolean } };
  'menu-open': {
    request: { field: FieldKind; form: FormKind };
    response: { token: string } | null;
  };
  'menu-state': { request: { token: string }; response: MenuState };
  /** The menu's PIN, tried by the background, which keeps the vault key. */
  'menu-unlock': {
    request: { token: string; pin: string };
    response: { result: 'unlocked' | 'wrong' | 'forgotten' };
  };
  /** The mark a frame's fields show, the toolbar's for the frame's site. */
  'icon-mark': { request: Record<string, never>; response: IconMark };
  /** Answers what to copy: a login's second-factor code, for the page after. */
  'menu-pick': { request: { token: string; pick: MenuPick }; response: { copy?: string } };
  'menu-close': { request: { token: string }; response: null };
  'auto-open': { request: { form: FormKind }; response: boolean };
  captured: { request: { submission: Submission }; response: null };
  'pending-notification': { request: Record<string, never>; response: { token: string } | null };
  'notification-state': { request: { token: string }; response: NotificationState };
  'notification-act': { request: { token: string; action: NotificationAction }; response: null };
  'passkey-create': { request: { passkey: PasskeyCreateRequest }; response: PasskeyResult };
  'passkey-get': { request: { passkey: PasskeyGetRequest }; response: PasskeyResult };
}

export type RequestType = keyof Requests;

export type Message = {
  [Type in RequestType]: { type: Type } & Requests[Type]['request'];
}[RequestType];

/** What the background tells a tab's content scripts. */
export type TabMessage =
  | { type: 'fill'; values: FillValues; sites: string[] | null; focus: boolean }
  | { type: 'show-notification'; token: string }
  | { type: 'close-menu' }
  /** Locked, unlocked, the vault read again: fields' marks are asked again. */
  | { type: 'icon-mark-changed' };

/** The frames' own messages to their content script, through `postMessage` (nothing secret). */
export type FrameMessage =
  | { source: 'ismou-pass-frame'; type: 'resize'; height: number }
  | { source: 'ismou-pass-frame'; type: 'close' }
  /** The menu wants the keyboard (its PIN): given when it was opened on purpose. */
  | { source: 'ismou-pass-frame'; type: 'focus' };
