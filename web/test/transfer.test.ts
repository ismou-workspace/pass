import {
  type DecryptedItem,
  emptyItemContent,
  ItemContentSchema,
} from '@ismou-workspace/pass-contracts/vault';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { toCsv, toPassJson } from '../src/features/transfer/exporters';
import { parseImport, UnreadableImportError } from '../src/features/transfer/importers';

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
                content: { cardholderName: 'Ada', number: '5555', expirationDate: '2027-11' },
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
    expect(result.items[1]).toMatchObject({ expiryMonth: '11', expiryYear: '2027' });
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
