import { useVaultSession } from '@ismou-workspace/pass-contracts/client';
import { useEffect } from 'react';

/** Every page of Pass in this browser listens here, framed ones too. A message can only lock. */
export const LOCK_CHANNEL = 'ismou-pass';

export function broadcastLock(): void {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel(LOCK_CHANNEL);
  channel.postMessage({ type: 'lock' });
  channel.close();
}

/** Locks this page when another one says so. */
export function useLockListener(): void {
  const { lock } = useVaultSession();
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(LOCK_CHANNEL);
    channel.onmessage = (event: MessageEvent<unknown>) => {
      const data = event.data as { type?: unknown } | null;
      if (data?.type === 'lock') void lock();
    };
    return () => channel.close();
  }, [lock]);
}
