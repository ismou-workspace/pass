import type { PinStore } from '@ismou-workspace/pass-contracts/client';
import { type PinUnlock, PinUnlockSchema } from '@ismou-workspace/pass-contracts/vault';

/*
 * What this browser keeps for Pass, in `localStorage`: never a secret on its own (the PIN's blob
 * needs the PIN and the server; the auto-lock delay is a preference).
 */

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage refused (private browsing): the feature simply isn't kept.
  }
}

/** This browser's PIN for an account. */
export function browserPinStore(accountId: string): PinStore {
  const key = `ismou.pass.pin.${accountId}`;
  return {
    load: async () => {
      const raw = read(key);
      if (!raw) return undefined;
      try {
        const parsed = PinUnlockSchema.safeParse(JSON.parse(raw));
        return parsed.success ? parsed.data : undefined;
      } catch {
        return undefined;
      }
    },
    save: async (pin: PinUnlock) => write(key, JSON.stringify(pin)),
    clear: async () => write(key, null),
  };
}

/** The delays offered before locking, in minutes. */
export const AUTO_LOCK_CHOICES = [5, 15, 30, 60, 240] as const;
export const DEFAULT_AUTO_LOCK_MINUTES = 15;
const AUTO_LOCK_KEY = 'ismou.pass.autoLockMinutes';

export function readAutoLockMinutes(): number {
  const value = Number(read(AUTO_LOCK_KEY));
  return (AUTO_LOCK_CHOICES as readonly number[]).includes(value)
    ? value
    : DEFAULT_AUTO_LOCK_MINUTES;
}

export function writeAutoLockMinutes(minutes: number): void {
  write(AUTO_LOCK_KEY, String(minutes));
  window.dispatchEvent(new Event(AUTO_LOCK_EVENT));
}

/** Fired on this page when the delay changes. */
export const AUTO_LOCK_EVENT = 'ismou-pass-auto-lock';
