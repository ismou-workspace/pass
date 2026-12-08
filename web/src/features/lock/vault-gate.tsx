import { useVaultKeyRecord, useVaultSession } from '@ismou-workspace/pass-contracts/client';
import { FullPageMessage, RetryMessage } from '@ismou-workspace/ui';
import { type ReactNode, useState } from 'react';
import { useMessages } from '../../translations';
import { SetupScreen } from './setup-screen';
import { UnlockScreen } from './unlock-screen';
import { useAutoLock } from './use-auto-lock';

/**
 * What stands before the vault: setting it up the first time, unlocking it each time. Its
 * children show only while it is unlocked.
 */
export function VaultGate({ children }: { children: ReactNode }) {
  const t = useMessages();
  const record = useVaultKeyRecord();
  const { state } = useVaultSession();
  // Being set up: the recovery key shows before the vault does.
  const [settingUp, setSettingUp] = useState(false);
  useAutoLock();

  if (record.isError) {
    return (
      <RetryMessage
        serviceName={t.layout.appName}
        error={record.error}
        onRetry={() => void record.refetch()}
      />
    );
  }
  if (record.isPending || state.status === 'loading') {
    return <FullPageMessage title={t.common.loading} loading />;
  }
  if (record.data === null || settingUp) {
    return <SetupScreen onStart={() => setSettingUp(true)} onDone={() => setSettingUp(false)} />;
  }
  if (state.status === 'locked') return <UnlockScreen />;
  return children;
}
