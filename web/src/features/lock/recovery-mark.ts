import { useChangeSettings } from '@ismou-workspace/pass-contracts/client';
import { useEffect } from 'react';

// The vault was opened by the recovery key, before anything of it could be written.
let pending = false;

export function markRecovered(): void {
  pending = true;
}

export function forgetRecovered(): void {
  pending = false;
}

/** Writes, once the vault is open, that the recovery key was used. */
export function useRecordRecovery(): void {
  const { mutate } = useChangeSettings();
  useEffect(() => {
    if (!pending) return;
    pending = false;
    mutate((settings) => ({ ...settings, recoveryKeyUsedAt: new Date().toISOString() }));
  }, [mutate]);
}
