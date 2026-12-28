import { useAppSession, useUndoable } from '@ismou-workspace/app-react';
import { UnlockForm } from '@ismou-workspace/pass-ui';
import { useMessages } from '../../translations';

import { LockColumn } from './lock-column';
import { useBrowserPinStore } from './use-pin-store';

/** The vault is locked: the master password, this browser's PIN, or the recovery key. */
export function UnlockScreen({ onRecover }: { onRecover: () => void }) {
  const t = useMessages();
  const { account } = useAppSession();
  const { done } = useUndoable();
  const pinStore = useBrowserPinStore();

  return (
    <LockColumn title={t.lock.title} text={t.lock.signedInAs(account.email)}>
      <UnlockForm
        pinStore={pinStore}
        onUnlocked={() => done({ message: t.lock.unlocked })}
        forgot={{ label: t.frame.useRecovery, onAct: onRecover }}
      />
    </LockColumn>
  );
}
