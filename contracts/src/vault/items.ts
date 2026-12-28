import { TINTS } from '@ismou-workspace/contracts';
import { z } from 'zod';
import { normalizeSearch } from './search.ts';

/*
 * What an item holds, once decrypted. Every field has a default, so an item written by an older
 * client still reads; a change only ever adds fields. Every object is `.loose()`: a key this client
 * doesn't know is kept as it was, so re-encoding the item on a write never erases a newer client's.
 */

export const ITEM_TYPES = ['login', 'card', 'identity', 'note'] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

/** The palette's colours, for vaults (the design system's). */
export const VAULT_COLORS = TINTS;
export const VaultColorSchema = z.enum(VAULT_COLORS);
export type VaultColor = z.infer<typeof VaultColorSchema>;

const text = (max: number) => z.string().max(max).default('');

export const CUSTOM_FIELD_KINDS = ['text', 'hidden', 'totp'] as const;
export type CustomFieldKind = (typeof CUSTOM_FIELD_KINDS)[number];

/** A field people add to an item: a text, a hidden value, a second-factor secret. */
export const CustomFieldSchema = z
  .object({
    id: z.string().min(1).max(64),
    kind: z.enum(CUSTOM_FIELD_KINDS).default('text'),
    label: text(200),
    value: text(10_000),
  })
  .loose();

export type CustomField = z.infer<typeof CustomFieldSchema>;

export const PASSWORD_HISTORY_MAX = 10;

export const PasswordHistoryEntrySchema = z
  .object({
    password: z.string().max(1_000),
    /** When it stopped being the password. */
    changedAt: z.iso.datetime(),
  })
  .loose();

export type PasswordHistoryEntry = z.infer<typeof PasswordHistoryEntrySchema>;

/** A passkey (WebAuthn, ES256) Pass made for a site, as an authenticator keeps it. */
export const PasskeySchema = z
  .object({
    /** base64url. */
    credentialId: z.string().min(1).max(1_400),
    rpId: z.string().min(1).max(253),
    rpName: text(200),
    /** The site's id of the account (base64url). */
    userHandle: text(200),
    userName: text(200),
    userDisplayName: text(200),
    /** The private key, PKCS#8, base64url. */
    privateKey: z.string().min(1).max(2_000),
    /** COSE algorithm: ES256. */
    algorithm: z.literal(-7).default(-7),
    counter: z.number().int().min(0).default(0),
    createdAt: z.iso.datetime(),
  })
  .loose();

export type Passkey = z.infer<typeof PasskeySchema>;

const TITLE_MAX = 500;

const common = {
  title: text(TITLE_MAX),
  note: text(50_000),
  favorite: z.boolean().default(false),
  /** When a device last filled or copied it: what the lists sort by. */
  lastUsedAt: z.iso.datetime().optional(),
  fields: z.array(CustomFieldSchema).max(100).default([]),
};

export const LoginContentSchema = z
  .object({
    type: z.literal('login'),
    ...common,
    username: text(500),
    email: text(500),
    password: text(1_000),
    /** A second-factor secret: an `otpauth://` URI, or its base32 secret alone. */
    totp: text(2_000),
    /** The sites it signs in to. */
    urls: z.array(z.string().max(2_000)).max(50).default([]),
    passkeys: z.array(PasskeySchema).max(20).default([]),
    passwordHistory: z.array(PasswordHistoryEntrySchema).max(PASSWORD_HISTORY_MAX).default([]),
  })
  .loose();

export const CardContentSchema = z
  .object({
    type: z.literal('card'),
    ...common,
    holder: text(200),
    number: text(40),
    /** `01`…`12`, or empty. */
    expiryMonth: text(2),
    /** Four digits, or empty. */
    expiryYear: text(4),
    code: text(10),
    pin: text(12),
  })
  .loose();

export const IdentityContentSchema = z
  .object({
    type: z.literal('identity'),
    ...common,
    firstName: text(200),
    middleName: text(200),
    lastName: text(200),
    email: text(500),
    phone: text(100),
    company: text(200),
    address1: text(500),
    address2: text(500),
    city: text(200),
    postalCode: text(50),
    state: text(200),
    country: text(200),
  })
  .loose();

export const NoteContentSchema = z.object({ type: z.literal('note'), ...common }).loose();

export const ItemContentSchema = z.discriminatedUnion('type', [
  LoginContentSchema,
  CardContentSchema,
  IdentityContentSchema,
  NoteContentSchema,
]);

export type ItemContent = z.infer<typeof ItemContentSchema>;
export type LoginContent = z.infer<typeof LoginContentSchema>;
export type CardContent = z.infer<typeof CardContentSchema>;
export type IdentityContent = z.infer<typeof IdentityContentSchema>;
export type NoteContent = z.infer<typeof NoteContentSchema>;
/** What a form fills in: every default applied. */
export type ItemContentInput = z.input<typeof ItemContentSchema>;

/** An empty item of a type, every field at its default. */
export function emptyItemContent<Type extends ItemType>(
  type: Type,
): Extract<ItemContent, { type: Type }> {
  return ItemContentSchema.parse({ type }) as Extract<ItemContent, { type: Type }>;
}

/** A decrypted item, with what the server knows of it. */
export interface DecryptedItem {
  id: string;
  vaultId: string;
  revision: number;
  trashedAt: string | null;
  createdAt: string;
  updatedAt: string;
  content: ItemContent;
}

/** The last four digits of a card number, for showing it (`•••• 4242`). */
export function cardEnding(number: string): string {
  const digits = number.replace(/\D/g, '');
  return digits.length >= 4 ? digits.slice(-4) : digits;
}

/** The card's network, from its number's first digits. */
export function cardBrand(number: string): 'visa' | 'mastercard' | 'amex' | 'other' {
  const digits = number.replace(/\D/g, '');
  if (/^4/.test(digits)) return 'visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'mastercard';
  if (/^3[47]/.test(digits)) return 'amex';
  return 'other';
}

export function identityName(content: IdentityContent): string {
  return [content.firstName, content.middleName, content.lastName]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ');
}

/** The line under an item's title: who it signs in as, which card, whose identity. */
export function itemSubtitle(content: ItemContent): string {
  switch (content.type) {
    case 'login':
      return content.username || content.email;
    case 'card':
      return content.number ? `•••• ${cardEnding(content.number)}` : content.holder;
    case 'identity':
      return identityName(content) || content.email;
    case 'note':
      return content.note.split('\n', 1)[0]?.slice(0, 120) ?? '';
  }
}

/** The text a search looks in: its title first, then what helps find it. */
export function itemSearchText(content: ItemContent): string {
  const parts = [content.title, itemSubtitle(content)];
  if (content.type === 'login') parts.push(content.email, content.username, ...content.urls);
  if (content.type === 'identity') parts.push(content.email, content.company);
  if (content.type === 'card') parts.push(content.holder);
  parts.push(
    ...content.fields.filter((field) => field.kind === 'text').map((field) => field.label),
  );
  parts.push(content.note.slice(0, 2_000));
  return normalizeSearch(parts.join(' '));
}

/**
 * A login saved again: its password changed goes into its history (newest first, the last
 * `PASSWORD_HISTORY_MAX` kept).
 */
export function withPasswordHistory(
  previous: ItemContent | undefined,
  next: ItemContent,
  now = new Date(),
): ItemContent {
  if (previous?.type !== 'login' || next.type !== 'login') return next;
  if (!previous.password || previous.password === next.password) return next;
  return {
    ...next,
    passwordHistory: [
      { password: previous.password, changedAt: now.toISOString() },
      ...next.passwordHistory.filter((entry) => entry.password !== previous.password),
    ].slice(0, PASSWORD_HISTORY_MAX),
  };
}

/** When an item was last put to use, else last changed (the favorites don't count). */
export function lastActivityOf(item: DecryptedItem): string {
  return item.content.lastUsedAt ?? item.updatedAt;
}

/** Sorted by the latest use, else the latest change, then by title. */
export function compareItems(a: DecryptedItem, b: DecryptedItem): number {
  return (
    lastActivityOf(b).localeCompare(lastActivityOf(a)) ||
    a.content.title.localeCompare(b.content.title, undefined, { sensitivity: 'base' }) ||
    a.id.localeCompare(b.id)
  );
}

/** A field's id, unique within its item. */
export function newFieldId(): string {
  // `getRandomValues` only: a phone has no `randomUUID`.
  return [...crypto.getRandomValues(new Uint8Array(4))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * A copy of an item, its title followed by `copySuffix`: not a favorite, never used, without the
 * former passwords, nor the passkeys (a passkey belongs to one item).
 */
export function duplicateOf(content: ItemContent, copySuffix: string): ItemContent {
  const { lastUsedAt, ...kept } = content;
  const copy = {
    ...kept,
    title: `${content.title}${copySuffix}`.slice(0, TITLE_MAX),
    favorite: false,
  };
  return ItemContentSchema.parse(
    copy.type === 'login' ? { ...copy, passkeys: [], passwordHistory: [] } : copy,
  );
}

/** Whether the item matches a search (every word somewhere in it). */
export function matchesSearch(content: ItemContent, query: string): boolean {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = itemSearchText(content);
  return words.every((word) => haystack.includes(word));
}
