import { randomUUID } from 'node:crypto';
import { fillPath } from '@ismou-workspace/contracts';
import {
  type Item,
  PASS_API_PATHS,
  type Vault,
  type VaultDeletion,
} from '@ismou-workspace/pass-contracts';
import { describe, expect, it } from 'vitest';
import { ADA, blob, createPassTest, GRACE, json } from './support/pass-test-app';

const itemPath = (itemId: string) => fillPath(PASS_API_PATHS.item, { itemId });
const vaultPath = (vaultId: string) => fillPath(PASS_API_PATHS.vault, { vaultId });
const restorationPath = (vaultId: string) => fillPath(PASS_API_PATHS.vaultRestoration, { vaultId });

/** Ada's vault with `count` items, and Grace's with one. */
async function filled(count = 3) {
  const test = createPassTest();
  const ada = test.signIn(ADA);
  const grace = test.signIn(GRACE);
  const vaultId = await test.setUp(ada);
  const graceVault = await test.setUp(grace);
  const ids = Array.from({ length: count }, () => randomUUID());
  await test.send(ada, 'POST', PASS_API_PATHS.itemsImport, {
    items: ids.map((id) => ({ id, vaultId, content: blob('v0') })),
  });
  const graceItem = randomUUID();
  await test.send(grace, 'POST', PASS_API_PATHS.items, {
    id: graceItem,
    vaultId: graceVault,
    content: blob('grace'),
  });
  const list = () => json<Item[]>(test.send(ada, 'GET', PASS_API_PATHS.items));
  await test.topics();
  return { test, ada, grace, vaultId, graceVault, graceItem, ids, list };
}

describe('a batch of changes', () => {
  it('changes every item at once, and reports one change', async () => {
    const { test, ada, ids, list } = await filled();
    const answered = await test.send(ada, 'POST', PASS_API_PATHS.itemsBatch, {
      items: ids.map((id) => ({ id, revision: 0, trashed: true })),
    });
    expect(answered.status).toBe(200);
    expect(await answered.json()).toHaveLength(3);
    expect((await list()).every(({ trashedAt, revision }) => trashedAt && revision === 1)).toBe(
      true,
    );
    expect(await test.topics()).toEqual([`${ADA}:items`]);
  });

  it('writes nothing when one change is refused', async () => {
    const { test, ada, graceVault, graceItem, ids, list } = await filled();
    const before = await list();
    const good = { id: ids[0], revision: 0, content: blob('v1') };
    for (const [bad, status] of [
      [{ id: ids[1], revision: 7, content: blob('v1') }, 409],
      [{ id: randomUUID(), revision: 0, trashed: true }, 404],
      [{ id: graceItem, revision: 0, content: blob('stolen') }, 404],
      [{ id: ids[1], revision: 0, vaultId: graceVault }, 400],
      [good, 400],
    ] as const) {
      const answered = await test.send(ada, 'POST', PASS_API_PATHS.itemsBatch, {
        items: [good, bad],
      });
      expect(answered.status).toBe(status);
    }
    expect(await list()).toEqual(before);
    expect(await test.topics()).toEqual([]);
  });

  it('refuses a body over its limit before reading it', async () => {
    const { test, ada, ids } = await filled(1);
    const answered = await test.send(ada, 'PUT', itemPath(ids[0] as string), {
      revision: 0,
      content: blob('x'.repeat(700_000)),
    });
    expect(answered.status).toBe(413);
  });
});

describe('a deletion of many items', () => {
  it('deletes for good, live items included', async () => {
    const { test, ada, ids, list } = await filled();
    const answered = await test.send(ada, 'POST', PASS_API_PATHS.itemsDeletion, {
      items: ids.slice(0, 2).map((id) => ({ id, revision: 0 })),
    });
    expect(answered.status).toBe(204);
    expect((await list()).map(({ id }) => id)).toEqual([ids[2]]);
    expect(await test.topics()).toEqual([`${ADA}:items`]);
  });

  it('deletes nothing when one is stale, unknown or another account’s', async () => {
    const { test, ada, grace, graceItem, ids, list } = await filled();
    for (const [bad, status] of [
      [{ id: ids[1], revision: 7 }, 409],
      [{ id: randomUUID(), revision: 0 }, 404],
      [{ id: graceItem, revision: 0 }, 404],
    ] as const) {
      const answered = await test.send(ada, 'POST', PASS_API_PATHS.itemsDeletion, {
        items: [{ id: ids[0], revision: 0 }, bad],
      });
      expect(answered.status).toBe(status);
    }
    expect(await list()).toHaveLength(3);
    expect(await json<Item[]>(test.send(grace, 'GET', PASS_API_PATHS.items))).toHaveLength(1);
    expect(await test.topics()).toEqual([]);
  });
});

describe('a vault restored', () => {
  /** Ada's first vault deleted, another one kept. */
  async function deleted() {
    const context = await filled();
    const { test, ada, vaultId } = context;
    await test.send(ada, 'POST', PASS_API_PATHS.vaults, { id: randomUUID(), content: blob() });
    const deletion = await json<VaultDeletion>(test.send(ada, 'DELETE', vaultPath(vaultId)));
    await test.topics();
    return { ...context, deletion };
  }

  it('comes back under its id with its items, but those changed or deleted since', async () => {
    const { test, ada, vaultId, graceItem, ids, list, deletion } = await deleted();
    const [kept, changed, gone] = ids as [string, string, string];
    await test.send(ada, 'PUT', itemPath(changed), { revision: 1, content: blob('v1') });
    await test.send(ada, 'DELETE', itemPath(gone));

    const restored = await test.send(ada, 'POST', restorationPath(vaultId), {
      content: blob('back'),
      items: [...deletion.items, { id: graceItem, revision: 0 }],
    });
    expect(restored.status).toBe(201);
    expect(await restored.json()).toMatchObject({ id: vaultId, content: blob('back') });
    const items = await list();
    expect(items.find(({ id }) => id === kept)).toMatchObject({ trashedAt: null, revision: 2 });
    expect(items.find(({ id }) => id === changed)?.trashedAt).not.toBeNull();
    expect(items).toHaveLength(2);
    expect(await test.topics()).toEqual([`${ADA}:items`, `${ADA}:vaults`]);
  });

  it('is refused while a vault has its id, and needs an id', async () => {
    const { test, ada, grace, vaultId, graceVault, deletion } = await deleted();
    const body = { content: blob(), items: deletion.items };
    expect((await test.send(ada, 'POST', restorationPath(graceVault), body)).status).toBe(409);
    expect((await test.send(ada, 'POST', restorationPath('not-an-id'), body)).status).toBe(400);

    // Another account takes nothing of Ada's out of her trash.
    expect((await test.send(grace, 'POST', restorationPath(vaultId), body)).status).toBe(201);
    const items = await json<Item[]>(test.send(ada, 'GET', PASS_API_PATHS.items));
    expect(items.every(({ trashedAt }) => trashedAt)).toBe(true);
    expect(await json<Vault[]>(test.send(ada, 'GET', PASS_API_PATHS.vaults))).toHaveLength(1);
  });
});
