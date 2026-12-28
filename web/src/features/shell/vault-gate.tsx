import { AppAccount, useUndoable } from '@ismou-workspace/app-react';
import { useVaultKeyRecord, useVaultSession } from '@ismou-workspace/pass-contracts/client';
import { UNLOCK_FIELD_ID } from '@ismou-workspace/pass-ui';
import { AppPage, Button, Display, Empty, Skeleton, useDelayed } from '@ismou-workspace/ui';
import { type ReactNode, useEffect, useState } from 'react';
import { useMessages } from '../../translations';
import { RecoverScreen } from '../lock/recover-screen';
import { SetupScreen } from '../lock/setup-screen';
import { UnlockScreen } from '../lock/unlock-screen';
import { PassBar } from './pass-bar';

/**
 * What stands before the vault: setting it up the first time, unlocking it each time. Its
 * children exist only while it is unlocked, so that locking takes every dialog, selection and
 * decrypted value with it. The address stays: unlocking shows what was asked.
 */
export function VaultGate({ children }: { children: ReactNode }) {
  const t = useMessages();
  const record = useVaultKeyRecord();
  const { state } = useVaultSession();
  const { forget } = useUndoable();
  // Being set up: the recovery key shows before the vault does.
  const [settingUp, setSettingUp] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const locked = state.status === 'locked';
  const slow = useDelayed();

  // What could be undone holds what was decrypted.
  useEffect(() => {
    if (locked) forget();
    else setRecovering(false);
  }, [locked, forget]);

  if (!record.isError && !record.isPending && record.data !== null && !settingUp) {
    if (state.status === 'unlocked') return children;
  }

  let content: ReactNode;
  if (record.isError) {
    content = (
      <Empty
        title={t.lock.couldNotOpen}
        action={
          <Button variant="white" onClick={() => void record.refetch()}>
            {t.common.retry}
          </Button>
        }
      >
        {t.lock.noAnswer}
      </Empty>
    );
  } else if (record.isPending || state.status === 'loading') {
    content = slow ? <Skeleton className="mx-auto h-64 w-full max-w-100 rounded-box" /> : null;
  } else if (record.data === null || settingUp) {
    content = <SetupScreen onStart={() => setSettingUp(true)} onDone={() => setSettingUp(false)} />;
  } else if (recovering) {
    content = <RecoverScreen onBack={() => setRecovering(false)} />;
  } else {
    content = <UnlockScreen onRecover={() => setRecovering(true)} />;
  }

  const focusPassword = () => document.getElementById(UNLOCK_FIELD_ID)?.focus();
  return (
    <AppPage
      tint="lilac"
      {...(locked &&
        record.data && {
          tools: (
            <Display
              items={[
                {
                  id: 'recover',
                  label: t.frame.useRecovery,
                  onSelect: () => setRecovering(true),
                },
              ]}
            />
          ),
        })}
      account={<AppAccount />}
      bar={<PassBar add={{ label: t.frame.add, onAct: focusPassword }} />}
    >
      {content}
    </AppPage>
  );
}
