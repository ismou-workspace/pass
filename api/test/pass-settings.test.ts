import { randomUUID } from 'node:crypto';
import { checkSettings } from '@ismou-workspace/app-server/testing';
import {
  APP_PROTOCOL_PATHS,
  fillPath,
  SETTINGS_PARAMS,
  SETTINGS_VOCABULARY,
  SettingsOverviewSchema,
  type SettingsPage,
  SettingsPageSchema,
  TrashEmptiedSchema,
  UsageAnswerSchema,
} from '@ismou-workspace/contracts';
import { PASS_API_PATHS } from '@ismou-workspace/pass-contracts';
import { describe, expect, it } from 'vitest';
import { passSettings } from '../src/pass.settings';
import { ADA, blob, createPassTest, GRACE, json, VAULT_KEY } from './support/pass-test-app';

type PassTest = ReturnType<typeof createPassTest>;

async function settings(test: PassTest, accountId: string, route: string, locale = 'en') {
  const token = await test.core.settingsToken({ accountId, scope: 'account' });
  const address = `${fillPath(route, { scope: 'account' })}?${SETTINGS_PARAMS.locale}=${locale}&${SETTINGS_PARAMS.vocabulary}=${SETTINGS_VOCABULARY}`;
  return test.pass.app.request(address, { headers: { authorization: `Bearer ${token}` } });
}

async function accountData(
  test: PassTest,
  kind: 'usage' | 'trash',
  accountId: string,
): Promise<unknown> {
  const token = await test.core.accountDataToken({ accountId, kind });
  const usage = kind === 'usage';
  return json(
    test.pass.app.request(usage ? APP_PROTOCOL_PATHS.usage : APP_PROTOCOL_PATHS.emptyTrash, {
      method: usage ? 'GET' : 'POST',
      headers: { authorization: `Bearer ${token}` },
    }),
  );
}

/** Ada with a live item and a trashed one; Grace with nothing. */
async function filled() {
  const test = createPassTest();
  const ada = test.signIn(ADA);
  const vaultId = await test.setUp(ada);
  const [live, trashed] = [randomUUID(), randomUUID()];
  for (const id of [live, trashed]) {
    await test.send(ada, 'POST', PASS_API_PATHS.items, { id, vaultId, content: blob('item') });
  }
  await test.send(ada, 'PUT', fillPath(PASS_API_PATHS.item, { itemId: trashed }), {
    revision: 0,
    trashed: true,
  });
  return { test, ada };
}

describe('Pass in Settings', () => {
  it('says the same of a full vault and of an empty one', async () => {
    const { test } = await filled();
    for (const locale of ['en', 'fr']) {
      const full = await json(settings(test, ADA, APP_PROTOCOL_PATHS.settingsOverview, locale));
      const empty = await json(settings(test, GRACE, APP_PROTOCOL_PATHS.settingsOverview, locale));
      expect(full).toEqual(empty);
      const overview = SettingsOverviewSchema.parse(full);
      expect(overview.attention).toBeUndefined();
      for (const entry of overview.entries) {
        expect(Object.keys(passSettings.pages)).toContain(entry.page);
      }
    }
  });

  it('frames Pass’ own page for each of its pages, with a link where it can’t', async () => {
    const call = { accountId: ADA, locale: 'fr', of: undefined, vocabulary: 1 } as const;
    const pages: SettingsPage[] = await checkSettings(passSettings, call);
    expect(pages.map(({ blocks }) => blocks[0])).toMatchObject([
      { block: 'custom', path: '/settings/frame', fallback: { path: '/settings' } },
      { path: '/settings/frame/extension', fallback: { path: '/settings/extension' } },
      { path: '/settings/frame/phone', fallback: { path: '/settings/phone' } },
      { path: '/settings/frame/never-saved', fallback: { path: '/settings/never-saved' } },
    ]);
    const test = createPassTest();
    const served = await json(
      settings(test, ADA, APP_PROTOCOL_PATHS.settingsPage.replace(':page', 'main')),
    );
    expect(SettingsPageSchema.parse(served).title).toBe('Pass');
  });
});

describe('what an account keeps', () => {
  it('counts its encrypted blobs, the trash apart', async () => {
    const { test } = await filled();
    const item = blob('item').length;
    const others = blob('vault').length + VAULT_KEY.byPassword.length + VAULT_KEY.byRecovery.length;
    expect(UsageAnswerSchema.parse(await accountData(test, 'usage', ADA))).toEqual({
      bytes: 2 * item + others,
      trashBytes: item,
    });
    expect(await accountData(test, 'usage', GRACE)).toEqual({ bytes: 0, trashBytes: 0 });
  });

  it('empties its trash when the core asks', async () => {
    const { test, ada } = await filled();
    expect(TrashEmptiedSchema.parse(await accountData(test, 'trash', ADA))).toEqual({
      items: 1,
      bytes: blob('item').length,
    });
    expect(await json(test.send(ada, 'GET', PASS_API_PATHS.items))).toHaveLength(1);
  });
});
