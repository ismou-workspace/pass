import { useUndoable } from '@ismou-workspace/app-react';
import { useVaultSession } from '@ismou-workspace/pass-contracts/client';
import { useEffect, useRef, useState } from 'react';
import { useMessages } from '../../translations';
import { AUTO_LOCK_EVENT, readAutoLockMinutes } from './device-stores';
import { hasUnsaved } from './unsaved';

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
/** How long unsaved text puts the lock off, at most. */
const UNSAVED_GRACE_MS = 60 * 60_000;

/** Locks the vault once the page was left alone for the delay chosen. */
export function useAutoLock(): void {
  const { state, lock } = useVaultSession();
  const { done } = useUndoable();
  const t = useMessages();
  const unlocked = state.status === 'unlocked';
  const [minutes, setMinutes] = useState(readAutoLockMinutes);
  const say = useRef<(after: number) => void>(undefined);
  say.current = (after) => done({ message: t.lock.afterInactivity(after) });

  useEffect(() => {
    const onChange = () => setMinutes(readAutoLockMinutes());
    window.addEventListener(AUTO_LOCK_EVENT, onChange);
    return () => window.removeEventListener(AUTO_LOCK_EVENT, onChange);
  }, []);

  useEffect(() => {
    if (!unlocked) return;
    let last = Date.now();
    const touch = () => {
      last = Date.now();
    };
    const check = () => {
      const idle = Date.now() - last;
      if (idle < minutes * 60_000 || (hasUnsaved() && idle < UNSAVED_GRACE_MS)) return;
      void lock().then(() => say.current?.(minutes));
    };
    for (const name of ACTIVITY_EVENTS) window.addEventListener(name, touch, { passive: true });
    // A tab coming back checks at once: timers sleep in hidden tabs.
    document.addEventListener('visibilitychange', check);
    const timer = setInterval(check, 15_000);
    return () => {
      for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, touch);
      document.removeEventListener('visibilitychange', check);
      clearInterval(timer);
    };
  }, [unlocked, minutes, lock]);
}
