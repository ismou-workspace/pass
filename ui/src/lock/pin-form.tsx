import { PIN_LENGTH, WrongPasswordError } from '@ismou-workspace/pass-contracts/vault';
import { CodeField, Field, Notice } from '@ismou-workspace/ui';
import { type FormEvent, useState } from 'react';
import { usePassUiMessages } from '../translations';

export interface PinFormProps {
  /** Names the form, for the button outside it that submits. */
  id: string;
  onSubmit: (pin: string, password: string) => void;
  /** Why the last try failed. */
  error?: Error | null;
}

/** A new PIN, twice, and the master password proving it is the person. */
export function PinForm({ id, onSubmit, error }: PinFormProps) {
  const t = usePassUiMessages();
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [password, setPassword] = useState('');
  const [tried, setTried] = useState(false);
  const short = pin.length < PIN_LENGTH;
  const differs = pin !== confirm;

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (!short && !differs && password) onSubmit(pin, password);
  }

  const wrong = error instanceof WrongPasswordError;
  return (
    <form id={id} noValidate onSubmit={submit} className="grid gap-4">
      <p>{t.pinForm.text}</p>
      <CodeField
        label={t.pinForm.pin}
        masked
        value={pin}
        onChange={setPin}
        error={tried && short ? t.pinForm.sixDigits : undefined}
      />
      <CodeField
        label={t.pinForm.confirm}
        masked
        value={confirm}
        onChange={setConfirm}
        error={tried && !short && differs ? t.pinForm.mismatch : undefined}
      />
      <Field
        label={t.lock.masterPassword}
        type="password"
        autoComplete="current-password"
        value={password}
        error={wrong ? t.lock.wrong : tried && !password ? t.lock.enter : undefined}
        onChange={(event) => setPassword(event.target.value)}
      />
      {error && !wrong && <Notice tone="warning">{error.message}</Notice>}
    </form>
  );
}
