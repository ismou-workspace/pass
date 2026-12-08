import { useVaultSession } from '@ismou-workspace/pass-contracts/client';
import { useEffect, useState } from 'react';
import { AUTO_LOCK_EVENT, readAutoLockMinutes } from './device-stores';

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

/**
 * Locks the vault once the page was left alone for the delay chosen, and on ⌘⇧L / Ctrl+Shift+L.
 */
export function useAutoLock(): void {
  const { state, lock } = useVaultSession();
  const unlocked = state.status === 'unlocked';
  const [minutes, setMinutes] = useState(readAutoLockMinutes);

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
      if (Date.now() - last >= minutes * 60_000) void lock();
    };
    const onKey = (event: KeyboardEvent) => {
      const mod = (event.metaKey || event.ctrlKey) && event.shiftKey && !event.altKey;
      if (mod && event.key.toLowerCase() === 'l') {
        event.preventDefault();
        void lock();
      }
    };
    for (const name of ACTIVITY_EVENTS) window.addEventListener(name, touch, { passive: true });
    window.addEventListener('keydown', onKey);
    // A tab coming back checks at once: timers sleep in hidden tabs.
    document.addEventListener('visibilitychange', check);
    const timer = setInterval(check, 15_000);
    return () => {
      for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, touch);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', check);
      clearInterval(timer);
    };
  }, [unlocked, minutes, lock]);
}
