import { useAppSession, useUndoable } from '@ismou-workspace/app-react';
import { useSetUpVault } from '@ismou-workspace/pass-contracts/client';
import { Button, Notice } from '@ismou-workspace/ui';
import { type FormEvent, useState } from 'react';
import { useMessages } from '../../translations';
import { LockColumn } from './lock-column';
import { useNewPassword } from './new-password-fields';
import { RecoveryKeyView } from './recovery-key-view';

/** The first visit: a master password, then the recovery key, then the vault. */
export function SetupScreen({
  onStart,
  onDone,
}: {
  /** Being set up: the gate keeps this screen until the recovery key is saved. */
  onStart: () => void;
  onDone: () => void;
}) {
  const t = useMessages();
  const { account } = useAppSession();
  const { done } = useUndoable();
  const setUp = useSetUpVault();
  const [recoveryKey, setRecoveryKey] = useState<string>();
  const password = useNewPassword({
    password: t.setup.password,
    confirm: t.setup.confirm,
    userInputs: [account.email, account.name],
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const chosen = password.check();
    if (!chosen) return;
    onStart();
    setUp.mutate(
      { password: chosen, vault: { name: t.setup.firstVault, color: 'lilac' } },
      { onSuccess: setRecoveryKey, onError: onDone },
    );
  }

  if (recoveryKey) {
    return (
      <LockColumn title={t.recoveryKey.title} text={t.recoveryKey.text}>
        <RecoveryKeyView
          recoveryKey={recoveryKey}
          action={t.recoveryKey.open}
          onDone={() => {
            done({ message: t.setup.ready });
            onDone();
          }}
        />
      </LockColumn>
    );
  }
  return (
    <LockColumn title={t.setup.title} text={t.setup.text}>
      <form noValidate onSubmit={submit} className="grid w-full gap-4">
        {password.fields}
        <Notice tone="warning">{t.setup.notice}</Notice>
        {setUp.error && (
          <Notice tone="warning" title={t.setup.failed}>
            {setUp.error.message}
          </Notice>
        )}
        <Button type="submit" variant="ink" wide busy={setUp.isPending}>
          {setUp.isPending ? t.setup.creating : t.setup.create}
        </Button>
      </form>
    </LockColumn>
  );
}
