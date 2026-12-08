import { useAppSession } from '@ismou-workspace/app-react';
import { useSetUpVault } from '@ismou-workspace/pass-contracts/client';
import { Button, ErrorAlert, InlineNote, SignInLayout, Stack, Text } from '@ismou-workspace/ui';
import { ShieldCheckIcon } from '@phosphor-icons/react';
import { type FormEvent, useState } from 'react';
import { useMessages } from '../../translations';
import { useNewPassword } from './new-password-fields';
import { RecoveryKit } from './recovery-kit';

export interface SetupScreenProps {
  /** The vault is being set up: the gate keeps this screen until the recovery key is saved. */
  onStart: () => void;
  /** The recovery key saved: the vault may open. */
  onDone: () => void;
}

/** The first visit: a master password, then the recovery key, then the vault. */
export function SetupScreen({ onStart, onDone }: SetupScreenProps) {
  const t = useMessages();
  const { account } = useAppSession();
  const setUp = useSetUpVault();
  const [recoveryKey, setRecoveryKey] = useState<string>();
  const password = useNewPassword({
    label: t.setup.password,
    confirmLabel: t.setup.confirm,
    userInputs: [account.email, account.name],
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const chosen = password.check();
    if (!chosen) return;
    onStart();
    setUp.mutate(
      { password: chosen, vault: { name: t.setup.firstVault, color: 'cyan' } },
      { onSuccess: setRecoveryKey, onError: onDone },
    );
  }

  if (recoveryKey) {
    return (
      <SignInLayout slogan={t.setup.slogan} heading={t.recoveryKit.heading}>
        <RecoveryKit recoveryKey={recoveryKey} onDone={onDone} />
      </SignInLayout>
    );
  }
  return (
    <SignInLayout slogan={t.setup.slogan} heading={t.setup.heading} thinking={setUp.isPending}>
      <Stack asChild gap="lg">
        <form noValidate onSubmit={handleSubmit}>
          <Text muted>{t.setup.intro}</Text>
          {password.fields}
          <InlineNote icon={<ShieldCheckIcon />}>{t.setup.noRecovery}</InlineNote>
          <ErrorAlert title={t.setup.failed} error={setUp.error} />
          <Button type="submit" size="lg" loading={setUp.isPending}>
            {setUp.isPending ? t.setup.creating : t.setup.create}
          </Button>
        </form>
      </Stack>
    </SignInLayout>
  );
}
