import { useAppSession } from '@ismou-workspace/app-react';
import { useRecover } from '@ismou-workspace/pass-contracts/client';
import { WrongRecoveryKeyError } from '@ismou-workspace/pass-contracts/vault';
import { UnlockForm } from '@ismou-workspace/pass-ui';
import {
  Button,
  ErrorAlert,
  FormField,
  Input,
  SignInLayout,
  Stack,
  Text,
} from '@ismou-workspace/ui';
import { type FormEvent, useId, useMemo, useState } from 'react';
import { useMessages } from '../../translations';
import { browserPinStore } from './device-stores';
import { useNewPassword } from './new-password-fields';

/** A forgotten master password: the recovery key, then a new master password. */
function RecoverForm({ onBack }: { onBack: () => void }) {
  const t = useMessages();
  const id = useId();
  const { account } = useAppSession();
  const recover = useRecover();
  const [recoveryKey, setRecoveryKey] = useState('');
  const password = useNewPassword({
    label: t.recover.newPassword,
    confirmLabel: t.recover.confirm,
    userInputs: [account.email, account.name],
  });
  const wrongKey = recover.error instanceof WrongRecoveryKeyError;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const chosen = password.check();
    if (chosen) recover.mutate({ recoveryKey, password: chosen });
  }

  return (
    <Stack asChild gap="lg">
      <form noValidate onSubmit={handleSubmit}>
        <Text muted>{t.recover.description}</Text>
        <FormField
          label={t.recover.key}
          htmlFor={`${id}-key`}
          error={wrongKey ? t.recover.wrongKey : undefined}
        >
          <Input
            id={`${id}-key`}
            value={recoveryKey}
            onChange={(event) => setRecoveryKey(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            autoFocus
          />
        </FormField>
        {password.fields}
        <ErrorAlert title={t.recover.failed} error={wrongKey ? null : recover.error} />
        <Button type="submit" size="lg" loading={recover.isPending}>
          {t.recover.submit}
        </Button>
        <Button type="button" variant="link" onClick={onBack}>
          {t.recover.back}
        </Button>
      </form>
    </Stack>
  );
}

/** The vault is locked: the master password, this browser's PIN, or the recovery key. */
export function UnlockScreen() {
  const t = useMessages();
  const { account } = useAppSession();
  const pinStore = useMemo(() => browserPinStore(account.id), [account.id]);
  const [recovering, setRecovering] = useState(false);

  return (
    <SignInLayout
      slogan={t.unlock.slogan}
      heading={recovering ? t.recover.heading : t.unlock.heading}
      footer={t.unlock.signedInAs(account.email)}
    >
      {recovering ? (
        <RecoverForm onBack={() => setRecovering(false)} />
      ) : (
        <UnlockForm pinStore={pinStore} onForgot={() => setRecovering(true)} />
      )}
    </SignInLayout>
  );
}
