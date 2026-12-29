import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LEFT_ALONE_MS, NotificationPage } from '../src/pages/notification/notification-page';
import type { ActResult, NotificationState } from '../src/shared/protocol';
import { background, close, press, reset, SIGNED_IN, see, show } from './support/page';

beforeEach(reset);
afterEach(async () => {
  vi.useRealTimers();
  await close();
});

const save: NotificationState = {
  status: 'ready',
  kind: 'save',
  host: 'pool.example',
  username: 'ada@home.test',
  title: 'Pool',
  vaults: [{ id: 'v1', name: 'Home', color: 'lilac' }],
};

async function notification(
  state: NotificationState | (() => NotificationState),
  result: ActResult = { status: 'done' },
) {
  const asked = background({
    status: () => SIGNED_IN,
    'notification-state': typeof state === 'function' ? state : () => state,
    'notification-act': () => result,
  });
  await show(<NotificationPage token="t1" />);
  return asked;
}

const actions = (asked: { type: string }[]) =>
  asked
    .filter((message) => message.type === 'notification-act')
    .map((message) => (message as unknown as { action: unknown }).action);

const closed = (asked: { type: string }[]) =>
  asked.some(
    (message) =>
      message.type === 'frame' &&
      (message as unknown as { message: { type: string } }).message.type === 'close',
  );

describe('the notification', () => {
  it('offers to save, then says it did', async () => {
    const asked = await notification(save, {
      status: 'done',
      toast: { kind: 'saved', title: 'Pool' },
    });
    await see('Save this login?');
    await see('ada@home.test');
    await press('Save');
    await see('“Pool” saved');
    expect(actions(asked)).toEqual([{ kind: 'save', vaultId: 'v1' }]);
    expect(closed(asked)).toBe(false);
  });

  it('the login’s picture takes its item’s tint, not the page’s', async () => {
    await notification(save);
    await see('Save this login?');
    expect(['mint', 'blue', 'peach', 'coral']).toContain(
      document.querySelector('[data-tint]')?.getAttribute('data-tint'),
    );
  });

  it('never for this site', async () => {
    const asked = await notification(save);
    await see('Save this login?');
    await press('Never for this site');
    expect(actions(asked)).toEqual([{ kind: 'never' }]);
    await vi.waitFor(() => expect(closed(asked)).toBe(true));
  });

  it('offers to update a password', async () => {
    const asked = await notification({
      status: 'ready',
      kind: 'update',
      host: 'pool.example',
      username: 'ada',
      title: 'Pool',
    });
    await see('Update the saved password?');
    await press('Update');
    expect(actions(asked)).toEqual([{ kind: 'update' }]);
  });

  it('locked: within 3 minutes, and nothing to type', async () => {
    await notification({ status: 'locked', kind: 'save', host: 'pool.example' });
    await see('Unlock it within 3 minutes');
    await see('Unlock Pass');
    expect(document.querySelector('input')).toBeNull();
  });

  it('failed: tries again', async () => {
    const asked = await notification({ status: 'failed', kind: 'save' }, { status: 'failed' });
    await see('Couldn’t save this login');
    await press('Try again');
    expect(actions(asked)).toEqual([{ kind: 'retry' }]);
    expect(closed(asked)).toBe(false);
  });

  it('a new passkey joins the site’s login, or a new one', async () => {
    const asked = await notification({
      status: 'ready',
      kind: 'passkey-create',
      host: 'train.example',
      rpId: 'train.example',
      userName: 'ada',
      logins: [{ itemId: 'i1', title: 'Train', subtitle: '' }],
      vaults: [{ id: 'v1', name: 'Home', color: 'lilac' }],
    });
    await see('Save a passkey for train.example?');
    await press('Save passkey');
    expect(actions(asked)).toEqual([{ kind: 'passkey-save', itemId: 'i1' }]);
  });

  it('signs in with a passkey, or with another', async () => {
    const asked = await notification({
      status: 'ready',
      kind: 'passkey-get',
      host: 'train.example',
      rpId: 'train.example',
      passkeys: [{ itemId: 'i1', credentialId: 'c', userName: 'ada', title: 'Train' }],
    });
    await see('Sign in to train.example');
    await press('Use another passkey');
    expect(actions(asked)).toEqual([{ kind: 'passkey-elsewhere' }]);
  });

  it('too late: says so', async () => {
    const asked = await notification({ status: 'expired' });
    await see('This took too long');
    await press('Close');
    expect(closed(asked)).toBe(true);
  });

  it('goes away after 30 seconds without the pointer over it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    const asked = await notification(save);
    await see('Save this login?');
    const page = document.querySelector('[role=dialog]') as HTMLElement;
    const pointer = (type: string) =>
      act(async () => {
        page.dispatchEvent(new MouseEvent(type, { bubbles: true, relatedTarget: document.body }));
      });
    await pointer('pointerover');
    await act(() => vi.advanceTimersByTimeAsync(LEFT_ALONE_MS * 2));
    expect(actions(asked)).toEqual([]);
    await pointer('pointerout');
    await act(() => vi.advanceTimersByTimeAsync(LEFT_ALONE_MS));
    expect(actions(asked)).toEqual([{ kind: 'dismiss' }]);
  });

  it('stays while a page waits for a passkey', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    const asked = await notification({
      status: 'ready',
      kind: 'passkey-get',
      host: 'train.example',
      rpId: 'train.example',
      passkeys: [],
    });
    await see('No passkey for this site');
    await act(() => vi.advanceTimersByTimeAsync(LEFT_ALONE_MS * 2));
    expect(actions(asked)).toEqual([]);
  });
});
