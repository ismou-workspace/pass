import {
  MASTER_PASSWORD_MIN_LENGTH,
  MASTER_PASSWORD_MIN_SCORE,
} from '@ismou-workspace/pass-contracts/vault';
import { PasswordStrength, useStrength } from '@ismou-workspace/pass-ui';
import { Field } from '@ismou-workspace/ui';
import { useState } from 'react';
import { useMessages } from '../../translations';

/** A new master password typed twice, measured as it is typed. */
export function useNewPassword(labels: {
  password: string;
  confirm: string;
  userInputs: string[];
  /** The meter is there before anything is typed, as in the preview's change dialog. */
  alwaysMeter?: boolean;
}) {
  const t = useMessages();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const score = useStrength(password, labels.userInputs);

  const fields = (
    <>
      <div className="grid gap-2">
        <Field
          label={labels.password}
          help={t.setup.hint}
          type="password"
          autoComplete="new-password"
          value={password}
          error={errors.password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <PasswordStrength
          password={password}
          inputs={labels.userInputs}
          always={labels.alwaysMeter}
        />
      </div>
      <Field
        label={labels.confirm}
        type="password"
        autoComplete="new-password"
        value={confirm}
        error={errors.confirm}
        onChange={(event) => setConfirm(event.target.value)}
      />
    </>
  );

  /** The password once it is long, strong and typed twice alike; says why not otherwise. */
  function check(): string | undefined {
    const found: typeof errors = {};
    if (password.length < MASTER_PASSWORD_MIN_LENGTH) found.password = t.setup.tooShort;
    else if (score === undefined || score < MASTER_PASSWORD_MIN_SCORE) {
      found.password = t.setup.tooEasy;
    } else if (confirm !== password) found.confirm = t.setup.mismatch;
    setErrors(found);
    return found.password || found.confirm ? undefined : password;
  }

  return { fields, check };
}
