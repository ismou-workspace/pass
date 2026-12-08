import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import {
  APP_PROTOCOL_PATHS,
  AppPackageSourceSchema,
  fillPath,
  PACKED_FIELDS,
  SECURITY_EVENT_CONTENT_TYPE,
  SECURITY_EVENTS,
} from '@ismou-workspace/contracts';
import {
  type Item,
  PASS_API_PATHS,
  type Settings,
  TRASH_TTL_MS,
  UNLOCK_KEY_MAX_ATTEMPTS,
  type UnlockKeySecret,
  type Vault,
  type VaultKey,
} from '@ismou-workspace/pass-contracts';
import { describe, expect, it } from 'vitest';
import { passManifest } from '../src/pass.manifest';
import { ADA, blob, createPassTest, GRACE, json, VAULT_KEY } from './support/pass-test-app';

const itemPath = (itemId: string) => fillPath(PASS_API_PATHS.item, { itemId });
const vaultPath = (vaultId: string) => fillPath(PASS_API_PATHS.vault, { vaultId });

describe('the vault key', () => {
  it('is set up once, changed from the revision read only, and reported', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    expect((await test.send(ada, 'GET', PASS_API_PATHS.vaultKey)).status).toBe(404);

    const created = await test.send(ada, 'POST', PASS_API_PATHS.vaultKey, VAULT_KEY);
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ ...VAULT_KEY, revision: 0 });
    expect((await test.send(ada, 'POST', PASS_API_PATHS.vaultKey, VAULT_KEY)).status).toBe(409);
    expect(await test.topics()).toEqual([`${ADA}:vault-key`]);

    const update = { ...VAULT_KEY, byPassword: blob('new-password'), revision: 0 };
    const changed = await json<VaultKey>(test.send(ada, 'PUT', PASS_API_PATHS.vaultKey, update));
    expect(changed).toMatchObject({ byPassword: blob('new-password'), revision: 1 });
    // Another device, from what it read before: refused.
    expect((await test.send(ada, 'PUT', PASS_API_PATHS.vaultKey, update)).status).toBe(409);
  });

  it('refuses what is not encrypted, and strangers', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    const plain = { ...VAULT_KEY, byPassword: 'my password' };
    expect((await test.send(ada, 'POST', PASS_API_PATHS.vaultKey, plain)).status).toBe(400);
    expect((await test.send({}, 'GET', PASS_API_PATHS.vaultKey)).status).toBe(401);
  });
});

describe('items', () => {
  it('are created into the account’s own vaults once the vault is set up', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    const item = { id: randomUUID(), vaultId: randomUUID(), content: blob('item') };
    expect((await test.send(ada, 'POST', PASS_API_PATHS.items, item)).status).toBe(409);

    const vaultId = await test.setUp(ada);
    expect((await test.send(ada, 'POST', PASS_API_PATHS.items, item)).status).toBe(404);
    const created = await test.send(ada, 'POST', PASS_API_PATHS.items, { ...item, vaultId });
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ ...item, vaultId, revision: 0, trashedAt: null });
    // The id is the client's: taken, it is refused.
    expect((await test.send(ada, 'POST', PASS_API_PATHS.items, { ...item, vaultId })).status).toBe(
      409,
    );
    expect(await test.topics()).toEqual([`${ADA}:items`, `${ADA}:vault-key`, `${ADA}:vaults`]);
  });

  it('stay each account’s own', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    const grace = test.signIn(GRACE);
    const vaultId = await test.setUp(ada);
    await test.setUp(grace);
    const id = randomUUID();
    await test.send(ada, 'POST', PASS_API_PATHS.items, { id, vaultId, content: blob() });

    expect(await json<Item[]>(test.send(grace, 'GET', PASS_API_PATHS.items))).toEqual([]);
    const update = { revision: 0, content: blob('stolen') };
    expect((await test.send(grace, 'PUT', itemPath(id), update)).status).toBe(404);
    expect((await test.send(grace, 'DELETE', itemPath(id))).status).toBe(404);
    expect((await test.send(grace, 'PUT', vaultPath(vaultId), update)).status).toBe(404);
    expect(await json<Item[]>(test.send(ada, 'GET', PASS_API_PATHS.items))).toHaveLength(1);
  });

  it('change from the revision read, go to the trash and back, and are deleted', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    const vaultId = await test.setUp(ada);
    const id = randomUUID();
    await test.send(ada, 'POST', PASS_API_PATHS.items, { id, vaultId, content: blob('v0') });

    const edited = await json<Item>(
      test.send(ada, 'PUT', itemPath(id), { revision: 0, content: blob('v1') }),
    );
    expect(edited).toMatchObject({ content: blob('v1'), revision: 1 });
    const stale = await test.send(ada, 'PUT', itemPath(id), { revision: 0, content: blob('v2') });
    expect(stale.status).toBe(409);

    const trashed = await json<Item>(
      test.send(ada, 'PUT', itemPath(id), { revision: 1, trashed: true }),
    );
    expect(trashed).toMatchObject({ content: blob('v1'), trashedAt: test.clock.now.toISOString() });
    const restored = await json<Item>(
      test.send(ada, 'PUT', itemPath(id), { revision: 2, trashed: false }),
    );
    expect(restored.trashedAt).toBeNull();

    expect((await test.send(ada, 'DELETE', itemPath(id))).status).toBe(204);
    expect(await json<Item[]>(test.send(ada, 'GET', PASS_API_PATHS.items))).toEqual([]);
  });

  it('are imported many at once, all or none', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    const vaultId = await test.setUp(ada);
    const items = Array.from({ length: 50 }, (_, index) => ({
      id: randomUUID(),
      vaultId,
      content: blob(`item${index}`),
    }));
    const imported = await test.send(ada, 'POST', PASS_API_PATHS.itemsImport, { items });
    expect(imported.status).toBe(201);
    expect(await imported.json()).toHaveLength(50);

    const again = await test.send(ada, 'POST', PASS_API_PATHS.itemsImport, {
      items: [{ id: randomUUID(), vaultId, content: blob() }, items[0]],
    });
    expect(again.status).toBe(409);
    expect(await json<Item[]>(test.send(ada, 'GET', PASS_API_PATHS.items))).toHaveLength(50);
  });

  it('go to the trash with their vault, and the trash empties itself after 30 days', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    const vaultId = await test.setUp(ada);
    const id = randomUUID();
    await test.send(ada, 'POST', PASS_API_PATHS.items, { id, vaultId, content: blob() });

    expect((await test.send(ada, 'DELETE', vaultPath(vaultId))).status).toBe(204);
    expect(await json<Vault[]>(test.send(ada, 'GET', PASS_API_PATHS.vaults))).toEqual([]);
    const [trashed] = await json<Item[]>(test.send(ada, 'GET', PASS_API_PATHS.items));
    expect(trashed?.trashedAt).toBe(test.clock.now.toISOString());
    await test.topics();

    test.clock.now = new Date(test.clock.now.getTime() + TRASH_TTL_MS - 1000);
    expect(test.pass.vaultService.purgeTrashes()).toBe(0);
    test.clock.now = new Date(test.clock.now.getTime() + 2000);
    expect(test.pass.vaultService.purgeTrashes()).toBe(1);
    expect(await json<Item[]>(test.send(ada, 'GET', PASS_API_PATHS.items))).toEqual([]);
    expect(await test.topics()).toEqual([`${ADA}:items`]);
  });

  it('answer the browser extension’s native session as a browser’s', async () => {
    const test = createPassTest();
    const vaultId = await test.setUp(test.signIn(ADA));
    const extension = test.extension(ADA);
    const created = await test.send(extension, 'POST', PASS_API_PATHS.items, {
      id: randomUUID(),
      vaultId,
      content: blob(),
    });
    expect(created.status).toBe(201);
    expect(await json<Item[]>(test.send(extension, 'GET', PASS_API_PATHS.items))).toHaveLength(1);
  });
});

describe('settings', () => {
  it('start empty and are saved from the revision read', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    await test.setUp(ada);
    expect(await json<Settings>(test.send(ada, 'GET', PASS_API_PATHS.settings))).toEqual({
      content: null,
      revision: 0,
    });
    const first = { content: blob('settings'), revision: 0 };
    expect(await json<Settings>(test.send(ada, 'PUT', PASS_API_PATHS.settings, first))).toEqual({
      content: blob('settings'),
      revision: 1,
    });
    expect((await test.send(ada, 'PUT', PASS_API_PATHS.settings, first)).status).toBe(409);
  });
});

describe('PINs', () => {
  it('release the secret for the right verifier, and forget it after too many wrong ones', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    const verifier = 'v'.repeat(43);
    const registered = await json<UnlockKeySecret>(
      test.send(ada, 'POST', PASS_API_PATHS.unlockKeys, { verifier }),
    );
    const secretPath = fillPath(PASS_API_PATHS.unlockKeySecret, { unlockKeyId: registered.id });

    expect(await json(test.send(ada, 'POST', secretPath, { verifier }))).toEqual(registered);
    // Another account can't try it.
    expect((await test.send(test.signIn(GRACE), 'POST', secretPath, { verifier })).status).toBe(
      404,
    );
    const wrong = { verifier: 'w'.repeat(43) };
    for (let attempt = 1; attempt < UNLOCK_KEY_MAX_ATTEMPTS; attempt++) {
      expect((await test.send(ada, 'POST', secretPath, wrong)).status).toBe(403);
    }
    expect((await test.send(ada, 'POST', secretPath, wrong)).status).toBe(404);
    expect((await test.send(ada, 'POST', secretPath, { verifier })).status).toBe(404);
  });

  it('count wrong tries in a row only, and are all forgotten at once', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    const verifier = 'v'.repeat(43);
    const { id } = await json<UnlockKeySecret>(
      test.send(ada, 'POST', PASS_API_PATHS.unlockKeys, { verifier }),
    );
    const secretPath = fillPath(PASS_API_PATHS.unlockKeySecret, { unlockKeyId: id });
    for (let round = 0; round < 3; round++) {
      for (let attempt = 1; attempt < UNLOCK_KEY_MAX_ATTEMPTS; attempt++) {
        await test.send(ada, 'POST', secretPath, { verifier: 'w'.repeat(43) });
      }
      expect((await test.send(ada, 'POST', secretPath, { verifier })).status).toBe(200);
    }
    expect((await test.send(ada, 'DELETE', PASS_API_PATHS.unlockKeys)).status).toBe(204);
    expect((await test.send(ada, 'POST', secretPath, { verifier })).status).toBe(404);
  });
});

describe('starting over and account deletion', () => {
  it('deletes everything of the account, PINs included, and nothing of the others', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    const grace = test.signIn(GRACE);
    const vaultId = await test.setUp(ada);
    const graceVault = await test.setUp(grace);
    await test.send(ada, 'POST', PASS_API_PATHS.items, {
      id: randomUUID(),
      vaultId,
      content: blob(),
    });
    await test.send(grace, 'POST', PASS_API_PATHS.items, {
      id: randomUUID(),
      vaultId: graceVault,
      content: blob(),
    });

    expect((await test.send(ada, 'DELETE', PASS_API_PATHS.vaultKey)).status).toBe(204);
    expect((await test.send(ada, 'GET', PASS_API_PATHS.vaultKey)).status).toBe(404);
    expect(await json<Item[]>(test.send(ada, 'GET', PASS_API_PATHS.items))).toEqual([]);
    expect(await json<Item[]>(test.send(grace, 'GET', PASS_API_PATHS.items))).toHaveLength(1);

    const notice = async () =>
      test.pass.app.request(APP_PROTOCOL_PATHS.events, {
        method: 'POST',
        headers: { 'content-type': SECURITY_EVENT_CONTENT_TYPE },
        body: await test.core.securityEvent(SECURITY_EVENTS.accountDeleted, GRACE),
      });
    expect((await notice()).status).toBe(202);
    expect((await test.send(test.signIn(GRACE), 'GET', PASS_API_PATHS.vaultKey)).status).toBe(404);
    expect(await json<Item[]>(test.send(test.signIn(GRACE), 'GET', PASS_API_PATHS.items))).toEqual(
      [],
    );
  });
});

const require = createRequire(import.meta.url);
/** The app's folder: its package file (each release names its runtime and bundle there). */
const APP_FOLDER = resolve(import.meta.dirname, '../..');

describe('the package file', () => {
  const written = JSON.parse(readFileSync(resolve(APP_FOLDER, 'ismou-app.json'), 'utf8'));
  for (const field of PACKED_FIELDS) delete written[field];
  const source = AppPackageSourceSchema.parse(written);

  it('describes this app, and ships the mark the design system draws for it', () => {
    expect(source.id).toBe(passManifest.id);
    const mark = require.resolve('@ismou-workspace/ui/favicons/pass.svg');
    expect(readFileSync(resolve(APP_FOLDER, source.icon ?? ''), 'utf8')).toBe(
      readFileSync(mark, 'utf8'),
    );
  });
});
