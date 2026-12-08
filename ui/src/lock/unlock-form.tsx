import {
  PinRefusedError,
  type PinStore,
  useDevicePin,
  useUnlock,
  useUnlockWithPin,
} from '@ismou-workspace/pass-contracts/client';
import { WrongPasswordError } from '@ismou-workspace/pass-contracts/vault';
import { Button, ErrorAlert, FormField, Input, Stack } from '@ismou-workspace/ui';
import { type FormEvent, useId, useState } from 'react';
import { usePassUiMessages } from '../translations';

export interface UnlockFormProps {
  /** Where this device keeps its PIN, if it set one. */
  pinStore: PinStore;
  /** Opens the recovery (the web; the extension sends there). */
  onForgot?: () => void;
}

/** Unlocks the vault: with this device's PIN when it has one, else with the master password. */
export function UnlockForm({ pinStore, onForgot }: UnlockFormProps) {
  const t = usePassUiMessages();
  const id = useId();
  const devicePin = useDevicePin(pinStore);
  const unlock = useUnlock();
  const unlockWithPin = useUnlockWithPin(pinStore);
  const [secret, setSecret] = useState('');
  const [usePassword, setUsePassword] = useState(false);
  const pinMode = Boolean(devicePin.data) && !usePassword;

  const failure = pinMode ? unlockWithPin.error : unlock.error;
  const fieldError =
    failure instanceof WrongPasswordError
      ? t.lock.wrongPassword
      : failure instanceof PinRefusedError
        ? failure.reason === 'wrong'
          ? t.lock.wrongPin
          : t.lock.pinForgotten
        : undefined;
  const otherError = failure && !fieldError ? failure : null;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!secret) return;
    const options = { onError: () => setSecret('') };
    if (pinMode) unlockWithPin.mutate(secret, options);
    else unlock.mutate(secret, options);
  }

  if (devicePin.isPending) return null;
  return (
    <Stack asChild gap="md">
      <form noValidate onSubmit={handleSubmit}>
        <FormField
          label={pinMode ? t.lock.pin : t.lock.masterPassword}
          htmlFor={`${id}-secret`}
          error={fieldError}
        >
          <Input
            id={`${id}-secret`}
            type="password"
            inputMode={pinMode ? 'numeric' : undefined}
            autoComplete={pinMode ? 'off' : 'current-password'}
            value={secret}
            onChange={(event) => setSecret(event.target.value)}
            size="lg"
            autoFocus
          />
        </FormField>
        <ErrorAlert title={t.lock.failed} error={otherError} />
        <Button type="submit" size="lg" loading={unlock.isPending || unlockWithPin.isPending}>
          {t.lock.unlock}
        </Button>
        {devicePin.data && (
          <Button
            type="button"
            variant="link"
            onClick={() => {
              setUsePassword(!usePassword);
              setSecret('');
            }}
          >
            {usePassword ? t.lock.usePin : t.lock.usePassword}
          </Button>
        )}
        {onForgot && !pinMode && (
          <Button type="button" variant="link" onClick={onForgot}>
            {t.lock.forgot}
          </Button>
        )}
      </form>
    </Stack>
  );
}
