import { useAppSession, useUndoable } from '@ismou-workspace/app-react';
import { useRecover } from '@ismou-workspace/pass-contracts/client';
import { WrongRecoveryKeyError } from '@ismou-workspace/pass-contracts/vault';
import { Button, Field, Notice } from '@ismou-workspace/ui';
import { type FormEvent, useState } from 'react';
import { useMessages } from '../../translations';
import { LockColumn } from './lock-column';
import { useNewPassword } from './new-password-fields';
import { forgetRecovered, markRecovered } from './recovery-mark';

/** A recovery key is 13 groups of 4 characters. */
const KEY_LENGTH = 52;

/** A forgotten master password: the recovery key, then a new one. */
export function RecoverScreen({ onBack }: { onBack: () => void }) {
  const t = useMessages();
  const { account } = useAppSession();
  const { done } = useUndoable();
  const recover = useRecover();
  const [key, setKey] = useState('');
  const [keyError, setKeyError] = useState<string>();
  const password = useNewPassword({
    password: t.recover.newPassword,
    confirm: t.setup.confirm,
    userInputs: [account.email, account.name],
  });
  const wrong = recover.error instanceof WrongRecoveryKeyError;

  function submit(event: FormEvent) {
    event.preventDefault();
    const typed = key.replace(/[\s-]/g, '').length;
    const problem =
      typed === 0
        ? t.recover.empty
        : typed < KEY_LENGTH
          ? t.recover.missing(KEY_LENGTH - typed)
          : undefined;
    setKeyError(problem);
    const chosen = password.check();
    if (problem || !chosen) return;
    // Said before the vault opens: this screen is gone once it does.
    markRecovered();
    recover.mutate(
      { recoveryKey: key, password: chosen },
      { onSuccess: () => done({ message: t.recover.changed }), onError: forgetRecovered },
    );
  }

  return (
    <LockColumn title={t.recover.title} text={t.recover.text}>
      <form noValidate onSubmit={submit} className="grid w-full gap-4">
        <Field
          label={t.recover.key}
          placeholder={t.recover.keyExample}
          value={key}
          autoComplete="off"
          spellCheck={false}
          autoFocus
          error={keyError ?? (wrong ? t.recover.wrong : undefined)}
          onChange={(event) => {
            setKey(event.target.value);
            setKeyError(undefined);
          }}
        />
        {password.fields}
        {recover.error && !wrong && (
          <Notice tone="warning" title={t.recover.failed}>
            {recover.error.message}
          </Notice>
        )}
        <Button type="submit" variant="ink" wide busy={recover.isPending}>
          {t.recover.save}
        </Button>
        <Button type="button" variant="bare" onClick={onBack}>
          {t.recover.back}
        </Button>
      </form>
    </LockColumn>
  );
}
