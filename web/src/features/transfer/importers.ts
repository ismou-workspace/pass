import {
  type CustomField,
  decodeBase64Url,
  encodeBase64Url,
  type ItemContentInput,
  ItemContentSchema,
  newFieldId,
  type Passkey,
  siteTitle,
} from '@ismou-workspace/pass-contracts/vault';
import { decode as decodeMessagePack } from '@msgpack/msgpack';
import { unzipSync } from 'fflate';
import Papa from 'papaparse';

/** The files Pass reads, each named after the manager that writes it. */
export type ImportFormat =
  | 'bitwardenJson'
  | 'bitwardenCsv'
  | 'protonJson'
  | 'protonCsv'
  | 'passJson'
  | 'chromeCsv'
  | 'firefoxCsv'
  | 'onePasswordCsv'
  | 'genericCsv';

export interface ImportResult {
  format: ImportFormat;
  items: ItemContentInput[];
}

/** A file Pass can't read (encrypted, damaged, of no known shape). */
export class UnreadableImportError extends Error {
  override readonly name = 'UnreadableImportError';

  /** The file is protected by a password: it has to be exported again without one. */
  get encrypted(): boolean {
    return this.message.startsWith('Encrypted');
  }
}

type Json = Record<string, unknown>;

const asObject = (value: unknown): Json =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {};
const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const str = (value: unknown): string =>
  typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A login's identifier: an email address goes in `email`, anything else in `username`. */
function identifier(value: string): { username: string; email: string } {
  const trimmed = value.trim();
  return EMAIL.test(trimmed) ? { username: '', email: trimmed } : { username: trimmed, email: '' };
}

function field(label: string, value: string, kind: CustomField['kind'] = 'text'): CustomField {
  return { id: newFieldId(), kind, label, value };
}

/** A login, its title taken from its site when it has none. */
function login(input: {
  title: string;
  username?: string;
  email?: string;
  password?: string;
  totp?: string;
  urls?: string[];
  note?: string;
  favorite?: boolean;
  lastUsedAt?: string;
  fields?: CustomField[];
  passkeys?: Passkey[];
}): ItemContentInput {
  const urls = (input.urls ?? []).map((url) => url.trim()).filter(Boolean);
  return {
    type: 'login',
    title: input.title.trim() || (urls[0] ? siteTitle(urls[0]) : ''),
    username: input.username ?? '',
    email: input.email ?? '',
    password: input.password ?? '',
    totp: input.totp ?? '',
    urls,
    note: input.note ?? '',
    favorite: input.favorite ?? false,
    ...(input.lastUsedAt ? { lastUsedAt: input.lastUsedAt } : {}),
    fields: input.fields ?? [],
    passkeys: input.passkeys ?? [],
  };
}

/** Two digits for a month written `1` or `01`. */
const month = (value: string) => {
  const digits = value.replace(/\D/g, '');
  return digits ? digits.padStart(2, '0').slice(-2) : '';
};
/** Four digits for a year written `27` or `2027`. */
const year = (value: string) => {
  const digits = value.replace(/\D/g, '');
  return digits.length === 2 ? `20${digits}` : digits.slice(0, 4);
};

/** Base64 of either alphabet, as base64url without padding. */
const base64Url = (value: string) =>
  value.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Bitwarden keeps credential ids as GUIDs, or `b64.<base64url>`. */
function credentialIdOf(value: string): string {
  if (value.startsWith('b64.')) return value.slice(4);
  const hex = value.replace(/-/g, '');
  if (/^[0-9a-f]{32}$/i.test(hex)) {
    return encodeBase64Url(
      Uint8Array.from(hex.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16)),
    );
  }
  return value;
}

function bitwardenPasskeys(credentials: unknown[]): Passkey[] {
  return credentials.flatMap((raw) => {
    const credential = asObject(raw);
    if (str(credential.keyAlgorithm) !== 'ECDSA' || str(credential.keyCurve) !== 'P-256') return [];
    const privateKey = base64Url(str(credential.keyValue));
    if (!privateKey || !str(credential.rpId)) return [];
    return [
      {
        credentialId: credentialIdOf(str(credential.credentialId)),
        rpId: str(credential.rpId),
        rpName: str(credential.rpName),
        userHandle: base64Url(str(credential.userHandle)),
        userName: str(credential.userName),
        userDisplayName: str(credential.userDisplayName),
        privateKey,
        algorithm: -7 as const,
        counter: Number(str(credential.counter)) || 0,
        createdAt: str(credential.creationDate) || new Date().toISOString(),
      },
    ];
  });
}

function bitwardenFields(raw: unknown): CustomField[] {
  return asArray(raw).flatMap((entry) => {
    const object = asObject(entry);
    const type = Number(object.type);
    // 3: a field linked to another, holding no value of its own.
    if (type === 3) return [];
    return [field(str(object.name), str(object.value), type === 1 ? 'hidden' : 'text')];
  });
}

function fromBitwardenJson(data: Json): ItemContentInput[] {
  if (data.encrypted === true) throw new UnreadableImportError('Encrypted Bitwarden export.');
  return asArray(data.items).flatMap((raw): ItemContentInput[] => {
    const item = asObject(raw);
    const common = {
      title: str(item.name),
      note: str(item.notes),
      favorite: item.favorite === true,
      fields: bitwardenFields(item.fields),
    };
    switch (Number(item.type)) {
      case 1: {
        const entry = asObject(item.login);
        const who = identifier(str(entry.username));
        return [
          login({
            ...common,
            ...who,
            password: str(entry.password),
            totp: str(entry.totp),
            urls: asArray(entry.uris).map((uri) => str(asObject(uri).uri)),
            passkeys: bitwardenPasskeys(asArray(entry.fido2Credentials)),
          }),
        ];
      }
      case 2:
        return [{ type: 'note', ...common }];
      case 3: {
        const card = asObject(item.card);
        return [
          {
            type: 'card',
            ...common,
            holder: str(card.cardholderName),
            number: str(card.number),
            expiryMonth: month(str(card.expMonth)),
            expiryYear: year(str(card.expYear)),
            code: str(card.code),
          },
        ];
      }
      case 4: {
        const identity = asObject(item.identity);
        return [
          {
            type: 'identity',
            ...common,
            firstName: str(identity.firstName),
            middleName: str(identity.middleName),
            lastName: str(identity.lastName),
            email: str(identity.email),
            phone: str(identity.phone),
            company: str(identity.company),
            address1: str(identity.address1),
            address2: [str(identity.address2), str(identity.address3)].filter(Boolean).join(', '),
            city: str(identity.city),
            postalCode: str(identity.postalCode),
            state: str(identity.state),
            country: str(identity.country),
          },
        ];
      }
      default:
        return [];
    }
  });
}

/** The DER around a P-256 private key `d` and its public point `x`, `y`, as PKCS#8 has it. */
const P256_PKCS8_HEAD = fromHex(
  '308187020100301306072a8648ce3d020106082a8648ce3d030107046d306b0201010420',
);
const P256_PKCS8_PUBLIC = fromHex('a14403420004');

function fromHex(hex: string): Uint8Array {
  return Uint8Array.from(hex.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16));
}

/** Bytes as Proton writes them: a MessagePack array of integers (or a `bin`). */
function protonBytes(value: unknown): Uint8Array | undefined {
  if (value instanceof Uint8Array) return value;
  if (
    Array.isArray(value) &&
    value.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255)
  )
    return Uint8Array.from(value as number[]);
  return undefined;
}

/** A value of one of Proton's enums (`{ t: 'int', c: -4 }`): its content. */
const untagged = (value: unknown): unknown => {
  const object = asObject(value);
  return 't' in object && 'c' in object ? object.c : value;
};

/**
 * A passkey of Proton Pass' export: its `content` is MessagePack (`{ c: bytes, v: 1 }`) of
 * MessagePack (the authenticator's key, as COSE parameters, its credential and user ids). ES256
 * only, as Pass signs; anything else or damaged is left out.
 */
export function protonPasskey(entry: Json): Passkey | undefined {
  try {
    const outer = asObject(decodeMessagePack(decodeBase64Url(base64Url(str(entry.content)))));
    const innerBytes = protonBytes(outer.c);
    if (!innerBytes) return undefined;
    const inner = asObject(decodeMessagePack(innerBytes));
    const key = asObject(inner.key);
    if (untagged(key.kty) !== 'EC2' || untagged(key.alg) !== 'ES256') return undefined;
    const parameters = new Map<number, unknown>();
    for (const pair of asArray(key.par)) {
      const [label, value] = asArray(pair);
      parameters.set(Number(untagged(label)), untagged(value));
    }
    // crv: an i128 in little-endian bytes; P-256 is 1.
    const curve = protonBytes(asObject(parameters.get(-1)).inner);
    if (curve?.[0] !== 1 || curve.slice(1).some((byte) => byte !== 0)) return undefined;
    const [x, y, d] = [-2, -3, -4].map((label) => protonBytes(parameters.get(label)));
    const credentialId = protonBytes(inner.cid);
    const rpId = str(inner.rid) || str(entry.rpId);
    if (x?.length !== 32 || y?.length !== 32 || d?.length !== 32 || !credentialId || !rpId)
      return undefined;
    const privateKey = new Uint8Array([...P256_PKCS8_HEAD, ...d, ...P256_PKCS8_PUBLIC, ...x, ...y]);
    const userHandle = protonBytes(inner.uhd);
    const createdAt = Number(entry.createTime);
    return {
      credentialId: encodeBase64Url(credentialId),
      rpId,
      rpName: str(entry.rpName),
      userHandle: userHandle ? encodeBase64Url(userHandle) : base64Url(str(entry.userHandle)),
      userName: str(inner.un) || str(entry.userName),
      userDisplayName: str(inner.udn) || str(entry.userDisplayName),
      privateKey: encodeBase64Url(privateKey),
      algorithm: -7,
      counter: Number(inner.cnt) || 0,
      createdAt: new Date(createdAt > 0 ? createdAt * 1000 : Date.now()).toISOString(),
    };
  } catch {
    return undefined;
  }
}

/** When Proton last used the item, else last changed it (seconds since 1970). */
function protonUsedAt(item: Json): string | undefined {
  const seconds = Number(item.lastUseTime) || Number(item.modifyTime);
  return seconds > 0 ? new Date(seconds * 1000).toISOString() : undefined;
}
function protonFields(raw: unknown): CustomField[] {
  return asArray(raw).map((entry) => {
    const object = asObject(entry);
    const data = asObject(object.data);
    const kind = str(object.type);
    return kind === 'totp'
      ? field(str(object.fieldName), str(data.totpUri), 'totp')
      : field(str(object.fieldName), str(data.content), kind === 'hidden' ? 'hidden' : 'text');
  });
}

function fromProtonJson(data: Json): ItemContentInput[] {
  if (data.encrypted === true) throw new UnreadableImportError('Encrypted Proton Pass export.');
  return Object.values(asObject(data.vaults)).flatMap((vault) =>
    asArray(asObject(vault).items).flatMap((raw): ItemContentInput[] => {
      const item = asObject(raw);
      // 2: in Proton's trash.
      if (Number(item.state) === 2) return [];
      const data = asObject(item.data);
      const metadata = asObject(data.metadata);
      const content = asObject(data.content);
      const common = {
        title: str(metadata.name),
        note: str(metadata.note),
        favorite: item.pinned === true,
        lastUsedAt: protonUsedAt(item),
        fields: protonFields(data.extraFields),
      };
      switch (str(data.type)) {
        case 'login': {
          const legacy = identifier(str(content.username));
          return [
            login({
              ...common,
              username: str(content.itemUsername) || legacy.username,
              email: str(content.itemEmail) || legacy.email,
              password: str(content.password),
              totp: str(content.totpUri),
              urls: asArray(content.urls).map(str),
              passkeys: asArray(content.passkeys).flatMap(
                (passkey) => protonPasskey(asObject(passkey)) ?? [],
              ),
            }),
          ];
        }
        case 'note':
          return [{ type: 'note', ...common }];
        case 'creditCard': {
          const [expiryYear = '', expiryMonth = ''] = str(content.expirationDate).split('-');
          return [
            {
              type: 'card',
              ...common,
              holder: str(content.cardholderName),
              number: str(content.number),
              expiryMonth: month(expiryMonth),
              expiryYear: year(expiryYear),
              code: str(content.verificationNumber),
              pin: str(content.pin),
            },
          ];
        }
        case 'identity': {
          const full = str(content.fullName).trim();
          const first =
            str(content.firstName) ||
            (full.includes(' ') ? full.slice(0, full.lastIndexOf(' ')) : full);
          const last =
            str(content.lastName) ||
            (full.includes(' ') ? full.slice(full.lastIndexOf(' ') + 1) : '');
          return [
            {
              type: 'identity',
              ...common,
              firstName: first,
              middleName: str(content.middleName),
              lastName: last,
              email: str(content.email),
              phone: str(content.phoneNumber),
              company: str(content.organization) || str(content.company),
              address1: str(content.streetAddress),
              address2: str(content.floor),
              city: str(content.city),
              postalCode: str(content.zipOrPostalCode),
              state: str(content.stateOrProvince),
              country: str(content.countryOrRegion),
            },
          ];
        }
        default:
          return [];
      }
    }),
  );
}

/** Pass' own export: every item, as it was. */
function fromPassJson(data: Json): ItemContentInput[] {
  return asArray(data.vaults).flatMap((vault) =>
    asArray(asObject(vault).items).flatMap((raw) => {
      const parsed = ItemContentSchema.safeParse(raw);
      return parsed.success ? [parsed.data] : [];
    }),
  );
}

type Row = Record<string, string>;

/** A row's value under the first of these headings it has (case and spaces ignored). */
function column(row: Row, ...names: string[]): string {
  for (const name of names) {
    const key = Object.keys(row).find(
      (candidate) =>
        candidate
          .trim()
          .toLowerCase()
          .replace(/[\s_-]/g, '') === name,
    );
    if (key !== undefined && row[key]) return row[key] ?? '';
  }
  return '';
}

function headingsOf(rows: Row[]): Set<string> {
  return new Set(
    Object.keys(rows[0] ?? {}).map((heading) =>
      heading
        .trim()
        .toLowerCase()
        .replace(/[\s_-]/g, ''),
    ),
  );
}

function csvFormat(headings: Set<string>): ImportFormat {
  const has = (...names: string[]) => names.every((name) => headings.has(name));
  if (has('loginuri', 'loginusername', 'loginpassword')) return 'bitwardenCsv';
  if (has('type', 'name', 'url', 'email', 'username', 'password', 'totp')) return 'protonCsv';
  if (has('url', 'username', 'password', 'httprealm')) return 'firefoxCsv';
  if (has('title', 'url', 'username', 'password') && headings.has('otpauth'))
    return 'onePasswordCsv';
  if (has('name', 'url', 'username', 'password') && headings.size <= 5) return 'chromeCsv';
  return 'genericCsv';
}

function fromCsvRow(format: ImportFormat, row: Row): ItemContentInput[] {
  switch (format) {
    case 'bitwardenCsv': {
      const fields = column(row, 'fields')
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          const at = line.indexOf(': ');
          return at < 0 ? field('', line) : field(line.slice(0, at), line.slice(at + 2));
        });
      const common = {
        title: column(row, 'name'),
        note: column(row, 'notes'),
        favorite: column(row, 'favorite') === '1',
        fields,
      };
      if (column(row, 'type') === 'note') return [{ type: 'note', ...common }];
      return [
        login({
          ...common,
          ...identifier(column(row, 'loginusername')),
          password: column(row, 'loginpassword'),
          totp: column(row, 'logintotp'),
          urls: column(row, 'loginuri').split(','),
        }),
      ];
    }
    case 'protonCsv': {
      const common = { title: column(row, 'name'), note: column(row, 'note') };
      const type = column(row, 'type');
      if (type === 'note') return [{ type: 'note', ...common }];
      if (type && type !== 'login') return [];
      const legacy = identifier(column(row, 'username'));
      return [
        login({
          ...common,
          username: legacy.username,
          email: column(row, 'email') || legacy.email,
          password: column(row, 'password'),
          totp: column(row, 'totp'),
          urls: column(row, 'url').split(','),
        }),
      ];
    }
    default: {
      const urls = column(row, 'url', 'uri', 'website', 'loginuri', 'site', 'address').split(',');
      const email = column(row, 'email', 'emailaddress', 'mail');
      const who = identifier(
        column(row, 'username', 'login', 'user', 'loginusername', 'identifiant'),
      );
      const item = login({
        title: column(row, 'name', 'title', 'nom', 'titre'),
        username: who.username,
        email: email || who.email,
        password: column(row, 'password', 'pass', 'loginpassword', 'motdepasse'),
        totp: column(row, 'otpauth', 'totp', 'otp', 'logintotp'),
        urls,
        note: column(row, 'note', 'notes', 'comment', 'extra'),
        favorite: column(row, 'favorite') === '1' || column(row, 'favorite') === 'true',
      });
      return item.type === 'login' && !item.password && !item.username && !item.email && !item.title
        ? []
        : [item];
    }
  }
}

function fromCsv(text: string): ImportResult {
  const parsed = Papa.parse<Row>(text.replace(/^﻿/, ''), {
    header: true,
    skipEmptyLines: 'greedy',
  });
  const rows = parsed.data.filter((row) => Object.values(row).some(Boolean));
  if (rows.length === 0) return { format: 'genericCsv', items: [] };
  const format = csvFormat(headingsOf(rows));
  return { format, items: rows.flatMap((row) => fromCsvRow(format, row)) };
}

function fromJson(text: string): ImportResult {
  let data: Json;
  try {
    data = asObject(JSON.parse(text));
  } catch {
    throw new UnreadableImportError('Not JSON.');
  }
  if (data.format === 'ismou-pass') return { format: 'passJson', items: fromPassJson(data) };
  if ('vaults' in data && !Array.isArray(data.vaults)) {
    return { format: 'protonJson', items: fromProtonJson(data) };
  }
  if (Array.isArray(data.items)) return { format: 'bitwardenJson', items: fromBitwardenJson(data) };
  throw new UnreadableImportError('Unknown JSON.');
}

/** Reads an export of another manager (or Pass' own): what it holds, as Pass' items. */
export function parseImport(name: string, bytes: Uint8Array): ImportResult {
  const lower = name.toLowerCase();
  if (lower.endsWith('.zip')) {
    let files: Record<string, Uint8Array>;
    try {
      files = unzipSync(bytes);
    } catch {
      throw new UnreadableImportError('Not a zip.');
    }
    const json = Object.entries(files).find(([path]) => path.toLowerCase().endsWith('.json'));
    if (!json) throw new UnreadableImportError('No JSON in the zip.');
    return fromJson(new TextDecoder().decode(json[1]));
  }
  const text = new TextDecoder().decode(bytes);
  if (lower.endsWith('.json') || /^\s*[{[]/.test(text)) return fromJson(text);
  return fromCsv(text);
}
