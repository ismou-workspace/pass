import {
  PinRefusedError,
  type PinStore,
  useDevicePin,
  useUnlock,
  useUnlockWithPin,
} from '@ismou-workspace/pass-contracts/client';
import { WrongPasswordError } from '@ismou-workspace/pass-contracts/vault';
import { Button, CodeField, Field, Notice } from '@ismou-workspace/ui';
import { type FormEvent, useState } from 'react';
import { usePassUiMessages } from '../translations';

/** The master password's field, for a client that puts the focus there. */
export const UNLOCK_FIELD_ID = 'pass-unlock';

export interface UnlockFormProps {
  /** Where this device keeps its PIN, if it set one. */
  pinStore: PinStore;
  onUnlocked?: () => void;
  /** What a forgotten password leads to, and its words. */
  forgot?: { label: string; onAct: () => void };
  /** What the PIN asks for, when it isn't "this device". */
  pinPrompt?: string;
}

/**
 * Unlocks the vault: with this device's PIN when it has one (six boxes, unlocking on the last
 * digit, no button), else with the master password.
 */
export function UnlockForm({ pinStore, onUnlocked, forgot, pinPrompt }: UnlockFormProps) {
  const t = usePassUiMessages();
  const devicePin = useDevicePin(pinStore);
  const unlock = useUnlock();
  const unlockWithPin = useUnlockWithPin(pinStore);
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [usePassword, setUsePassword] = useState(false);
  const [empty, setEmpty] = useState(false);
  const pinMode = Boolean(devicePin.data) && !usePassword;

  const pinFailure = unlockWithPin.error;
  const refused = pinFailure instanceof PinRefusedError ? pinFailure : undefined;
  const forgotten = refused?.reason === 'forgotten';

  function submit(event: FormEvent) {
    event.preventDefault();
    setEmpty(!password);
    if (!password) return;
    unlock.mutate(password, { onSuccess: onUnlocked, onError: () => setPassword('') });
  }

  function withPin(value: string) {
    unlockWithPin.mutate(value, {
      onSuccess: onUnlocked,
      onError: () => setPin(''),
    });
  }

  if (devicePin.isPending) return null;
  const passwordError = empty
    ? t.lock.enter
    : unlock.error instanceof WrongPasswordError
      ? t.lock.wrong
      : undefined;

  return (
    <form noValidate onSubmit={submit} className="grid w-full gap-3">
      {forgotten && <Notice tone="warning">{t.lock.pinRemoved}</Notice>}
      {pinMode ? (
        <CodeField
          label={pinPrompt ?? t.lock.pinPrompt}
          masked
          autoFocus
          value={pin}
          onChange={setPin}
          onComplete={withPin}
          disabled={unlockWithPin.isPending}
          error={
            refused
              ? t.lock.wrongPin(refused.attemptsLeft)
              : pinFailure
                ? t.lock.needsServer
                : undefined
          }
        />
      ) : (
        <>
          <Field
            id={UNLOCK_FIELD_ID}
            label={t.lock.masterPassword}
            type="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            error={passwordError}
            onChange={(event) => {
              setPassword(event.target.value);
              setEmpty(false);
            }}
          />
          {unlock.error && !(unlock.error instanceof WrongPasswordError) && (
            <Notice tone="warning" title={t.lock.failed}>
              {unlock.error.message}
            </Notice>
          )}
          <Button type="submit" variant="ink" size="large" wide busy={unlock.isPending}>
            {t.lock.unlock}
          </Button>
        </>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        {devicePin.data && (
          <Button
            type="button"
            variant="bare"
            onClick={() => {
              setUsePassword(!usePassword);
              setPin('');
              setPassword('');
            }}
          >
            {usePassword ? t.lock.usePin : t.lock.useMaster}
          </Button>
        )}
        {forgot && !pinMode && (
          <Button type="button" variant="bare" onClick={forgot.onAct}>
            {forgot.label}
          </Button>
        )}
      </div>
    </form>
  );
}
