import {
  type DecryptedItem,
  decodeBase64Url,
  emptyItemContent,
  ItemContentSchema,
} from '@ismou-workspace/pass-contracts/vault';
import { encode as encodeMessagePack } from '@msgpack/msgpack';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { toCsv, toPassJson } from '../src/features/transfer/exporters';
import { planImport } from '../src/features/transfer/import-plan';
import {
  parseImport,
  protonPasskey,
  UnreadableImportError,
} from '../src/features/transfer/importers';

const bytes = (text: string) => new TextEncoder().encode(text);

describe('importing', () => {
  it('reads Bitwarden’s JSON: every type, fields, and passkeys', () => {
    const file = {
      encrypted: false,
      folders: [],
      items: [
        {
          type: 1,
          name: 'GitHub',
          notes: 'work',
          favorite: true,
          fields: [
            { name: 'Recovery', value: 'abc', type: 1 },
            { name: 'Linked', value: null, type: 3 },
          ],
          login: {
            uris: [{ uri: 'https://github.com/login' }],
            username: 'ada@example.com',
            password: 'hunter2',
            totp: 'JBSWY3DPEHPK3PXP',
            fido2Credentials: [
              {
                credentialId: '6f1d2c3b-4a59-4e68-8f7a-1b2c3d4e5f60',
                keyType: 'public-key',
                keyAlgorithm: 'ECDSA',
                keyCurve: 'P-256',
                keyValue: 'MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQg+/=',
                rpId: 'github.com',
                userHandle: 'dXNlcg==',
                userName: 'ada',
                counter: '3',
                rpName: 'GitHub',
                userDisplayName: 'Ada',
                creationDate: '2026-01-02T03:04:05.000Z',
              },
            ],
          },
        },
        { type: 2, name: 'Wifi', notes: 'password: x' },
        {
          type: 3,
          name: 'Visa',
          card: {
            cardholderName: 'Ada',
            number: '4111111111111111',
            expMonth: '3',
            expYear: '29',
            code: '123',
          },
        },
        {
          type: 4,
          name: 'Me',
          identity: { firstName: 'Ada', lastName: 'Lovelace', city: 'London' },
        },
      ],
    };
    const result = parseImport('bitwarden.json', bytes(JSON.stringify(file)));
    expect(result.format).toBe('bitwardenJson');
    const items = result.items.map((item) => ItemContentSchema.parse(item));
    expect(items.map((item) => item.type)).toEqual(['login', 'note', 'card', 'identity']);
    const [login, , card, identity] = items;
    expect(login).toMatchObject({
      title: 'GitHub',
      favorite: true,
      email: 'ada@example.com',
      username: '',
      password: 'hunter2',
      urls: ['https://github.com/login'],
      fields: [{ label: 'Recovery', value: 'abc', kind: 'hidden' }],
    });
    expect(login?.type === 'login' && login.passkeys[0]).toMatchObject({
      credentialId: 'bx0sO0pZTmiPehssPU5fYA',
      rpId: 'github.com',
      userHandle: 'dXNlcg',
      privateKey: 'MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQg-_',
      counter: 3,
    });
    expect(card).toMatchObject({ expiryMonth: '03', expiryYear: '2029', code: '123' });
    expect(identity).toMatchObject({ firstName: 'Ada', lastName: 'Lovelace', city: 'London' });
  });

  it('refuses an encrypted export', () => {
    expect(() =>
      parseImport('bitwarden.json', bytes(JSON.stringify({ encrypted: true, items: [] }))),
    ).toThrow(UnreadableImportError);
  });

  it('reads Proton Pass’ zip, its trash left out', () => {
    const data = {
      version: '1.21.0',
      encrypted: false,
      vaults: {
        share: {
          name: 'Personal',
          items: [
            {
              state: 1,
              pinned: true,
              data: {
                type: 'login',
                metadata: { name: 'Proton', note: '' },
                extraFields: [{ fieldName: 'PIN', type: 'hidden', data: { content: '1234' } }],
                content: {
                  itemEmail: 'ada@proton.me',
                  itemUsername: 'ada',
                  password: 'secret',
                  urls: ['https://account.proton.me'],
                  totpUri: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP',
                },
              },
            },
            {
              state: 1,
              data: {
                type: 'creditCard',
                metadata: { name: 'Card' },
                content: {
                  cardholderName: 'Ada',
                  number: '5555',
                  verificationNumber: '123',
                  pin: '0000',
                  expirationDate: '2027-11',
                },
              },
            },
            { state: 2, data: { type: 'note', metadata: { name: 'Trashed' }, content: {} } },
          ],
        },
      },
    };
    const zip = zipSync({ 'Proton Pass/data.json': strToU8(JSON.stringify(data)) });
    const result = parseImport('export.zip', zip);
    expect(result.format).toBe('protonJson');
    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({
      type: 'login',
      favorite: true,
      email: 'ada@proton.me',
      username: 'ada',
      fields: [{ label: 'PIN', kind: 'hidden', value: '1234' }],
    });
    expect(result.items[1]).toMatchObject({
      expiryMonth: '11',
      expiryYear: '2027',
      code: '123',
      pin: '0000',
    });
  });

  it('recognises each manager’s CSV by its headings', () => {
    const cases: [string, string, string][] = [
      ['chrome.csv', 'name,url,username,password,note\nX,https://x.com,ada,pw,', 'chromeCsv'],
      [
        'firefox.csv',
        '"url","username","password","httpRealm","formActionOrigin","guid","timeCreated","timeLastUsed","timePasswordChanged"\n"https://x.com","ada","pw","","","{1}","1","1","1"',
        'firefoxCsv',
      ],
      [
        'bitwarden.csv',
        'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n,1,login,X,,"PIN: 1",0,https://x.com,ada,pw,',
        'bitwardenCsv',
      ],
      [
        'proton.csv',
        'type,name,url,email,username,password,note,totp,createTime,modifyTime,vault\nlogin,X,https://x.com,ada@x.com,ada,pw,,,,,Personal',
        'protonCsv',
      ],
      [
        '1password.csv',
        'Title,Url,Username,Password,OTPAuth,Favorite,Archived,Tags,Notes\nX,https://x.com,ada,pw,,false,false,,',
        'onePasswordCsv',
      ],
      ['mine.csv', 'Site;;\nWebsite,Login,Pass\nhttps://x.com,ada,pw', 'genericCsv'],
    ];
    for (const [name, text, format] of cases) {
      const result = parseImport(name, bytes(text));
      expect(result.format, name).toBe(format);
      if (format !== 'genericCsv') {
        expect(result.items[0], name).toMatchObject({ type: 'login', password: 'pw' });
        expect((result.items[0] as { urls: string[] }).urls, name).toEqual(['https://x.com']);
      }
    }
  });
});

describe("Proton Pass' passkeys", () => {
  /** A passkey as Proton Pass exports it (MessagePack in MessagePack, bytes as integer arrays). */
  async function protonExport() {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
      'verify',
    ]);
    const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
    const ints = (base64url: string) => [...decodeBase64Url(base64url)];
    const tagged = (t: string, c: unknown) => ({ t, c });
    const inner = encodeMessagePack({
      key: {
        kty: tagged('assign', 'EC2'),
        kid: [],
        alg: tagged('assign', 'ES256'),
        kops: [],
        biv: [],
        par: [
          [tagged('int', -1), tagged('int', { inner: [1, ...new Array(15).fill(0)] })],
          [tagged('int', -2), tagged('bytes', ints(jwk.x ?? ''))],
          [tagged('int', -3), tagged('bytes', ints(jwk.y ?? ''))],
          [tagged('int', -4), tagged('bytes', ints(jwk.d ?? ''))],
        ],
      },
      cid: [1, 2, 3, 4, 5, 6, 7, 8],
      rid: 'github.com',
      uhd: [9, 9, 9],
      cnt: null,
      ext: { hmac_secret: null },
      udn: 'Ada Lovelace',
      un: 'ada',
    });
    const outer = encodeMessagePack({ c: [...inner], v: 1 });
    return {
      publicKey: pair.publicKey,
      entry: {
        keyId: 'AQIDBAUGBwg',
        content: btoa(String.fromCharCode(...outer)),
        domain: 'github.com',
        rpId: 'github.com',
        rpName: 'GitHub',
        userName: 'ada',
        userDisplayName: 'Ada Lovelace',
        userId: 'CQkJ',
        createTime: 1_765_000_000,
        note: '',
        credentialId: 'AQIDBAUGBwg=',
        userHandle: 'CQkJ',
      },
    };
  }

  it('import with a key that signs as the one Proton kept', async () => {
    const { entry, publicKey } = await protonExport();
    const passkey = protonPasskey(entry);
    expect(passkey).toMatchObject({
      credentialId: 'AQIDBAUGBwg',
      rpId: 'github.com',
      rpName: 'GitHub',
      userHandle: 'CQkJ',
      userName: 'ada',
      userDisplayName: 'Ada Lovelace',
      algorithm: -7,
      counter: 0,
      createdAt: new Date(1_765_000_000_000).toISOString(),
    });
    const key = await crypto.subtle.importKey(
      'pkcs8',
      decodeBase64Url(passkey?.privateKey ?? ''),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign'],
    );
    const data = new TextEncoder().encode('challenge');
    const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, data);
    expect(
      await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, signature, data),
    ).toBe(true);
  });

  it('come with their login, and a damaged one is left out', async () => {
    const { entry } = await protonExport();
    expect(protonPasskey({ ...entry, content: 'bm90IG1zZ3BhY2s=' })).toBeUndefined();
    const data = {
      version: '1.42.0',
      encrypted: false,
      vaults: {
        share: {
          name: 'Personal',
          items: [
            {
              state: 1,
              pinned: false,
              data: {
                type: 'login',
                metadata: { name: 'GitHub', note: '' },
                extraFields: [],
                content: {
                  itemEmail: 'ada@example.com',
                  password: 'hunter2',
                  urls: ['https://github.com'],
                  passkeys: [entry, { ...entry, content: '' }],
                },
              },
            },
          ],
        },
      },
    };
    const zip = zipSync({ 'Proton Pass/data.json': strToU8(JSON.stringify(data)) });
    const [login] = parseImport('proton.zip', zip).items;
    expect(login?.type === 'login' && login.passkeys?.map((passkey) => passkey.rpId)).toEqual([
      'github.com',
    ]);
  });
});

describe('importing again', () => {
  const stored = (content: ReturnType<typeof ItemContentSchema.parse>, trashed = false) =>
    ({
      id: crypto.randomUUID(),
      vaultId: 'vault',
      revision: 1,
      createdAt: '2026-12-09T10:00:00.000Z',
      updatedAt: '2026-12-09T10:00:00.000Z',
      trashedAt: trashed ? '2026-12-09T10:00:00.000Z' : null,
      content,
    }) as unknown as DecryptedItem;
  const passkey = {
    credentialId: 'AQID',
    rpId: 'github.com',
    rpName: 'GitHub',
    userHandle: 'CQkJ',
    userName: 'ada',
    userDisplayName: 'Ada',
    privateKey: 'key',
    algorithm: -7 as const,
    counter: 0,
    createdAt: '2026-12-09T10:00:00.000Z',
  };
  const github = {
    ...emptyItemContent('login'),
    title: 'GitHub',
    email: 'ada@example.com',
    password: 'hunter2',
    urls: ['https://github.com'],
    fields: [{ id: 'a', kind: 'text' as const, label: 'Recovery', value: 'abc' }],
  };

  it('adds the passkeys of logins Pass has, makes the others, and skips the rest', () => {
    const items = [
      stored(ItemContentSchema.parse(github)),
      stored(ItemContentSchema.parse({ ...emptyItemContent('note'), title: 'Wifi' })),
      stored(ItemContentSchema.parse({ ...emptyItemContent('note'), title: 'Gone' }), true),
    ];
    const plan = planImport(
      [
        // The same login, its field id made up again, now with its passkey.
        { ...github, fields: [{ ...github.fields[0], id: 'b' }], passkeys: [passkey] },
        { ...emptyItemContent('note'), title: 'Wifi' },
        { ...emptyItemContent('note'), title: 'Gone' },
        { ...emptyItemContent('note'), title: 'New' },
        { ...emptyItemContent('note'), title: 'New' },
      ],
      items,
    );
    expect(plan.existing).toBe(2);
    expect(plan.passkeys).toEqual([{ item: items[0], added: [passkey] }]);
    expect(plan.create.map((content) => content.title)).toEqual(['Gone', 'New']);
  });
});

describe('exporting', () => {
  const item = (
    content: DecryptedItem['content'],
    trashedAt: string | null = null,
  ): DecryptedItem => ({
    id: crypto.randomUUID(),
    vaultId: 'v1',
    revision: 0,
    trashedAt,
    createdAt: '',
    updatedAt: '',
    content,
  });
  const login = {
    ...emptyItemContent('login'),
    title: 'X',
    username: 'ada',
    password: 'pw',
    urls: ['https://x.com'],
  };

  it('writes Pass’ JSON, which imports back', () => {
    const vault = {
      id: 'v1',
      revision: 0,
      createdAt: '',
      content: { name: 'Mine', color: 'cyan' as const },
    };
    const json = toPassJson(
      [vault],
      [item(login), item(login, '2026-01-01T00:00:00.000Z')],
      () => 'v1',
    );
    const back = parseImport('pass.json', bytes(json));
    expect(back.format).toBe('passJson');
    expect(back.items).toEqual([login]);
  });

  it('writes the logins as CSV other managers read', () => {
    const csv = toCsv([item(login), item(emptyItemContent('note'))]);
    expect(csv.split('\r\n')).toEqual([
      'name,url,username,email,password,totp,note',
      'X,https://x.com,ada,,pw,,',
    ]);
    expect(parseImport('back.csv', bytes(csv)).items[0]).toMatchObject({
      username: 'ada',
      password: 'pw',
    });
  });
});
