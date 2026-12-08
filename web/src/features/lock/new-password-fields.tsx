import {
  MASTER_PASSWORD_MIN_LENGTH,
  MASTER_PASSWORD_MIN_SCORE,
} from '@ismou-workspace/pass-contracts/vault';
import { StrengthMeter, useStrength } from '@ismou-workspace/pass-ui';
import { FormField, Input, Stack } from '@ismou-workspace/ui';
import { useId, useState } from 'react';
import { useMessages } from '../../translations';

export interface NewPassword {
  /** The fields, to put in a form. */
  fields: React.ReactNode;
  /** The password, once it is long, strong and typed twice alike; shows why not otherwise. */
  check: () => string | undefined;
  reset: () => void;
}

/** A new master password, typed twice, measured as it is typed. */
export function useNewPassword({
  label,
  confirmLabel,
  userInputs = [],
}: {
  label: string;
  confirmLabel: string;
  userInputs?: string[];
}): NewPassword {
  const t = useMessages();
  const id = useId();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const score = useStrength(password, userInputs);

  return {
    fields: (
      <Stack gap="md">
        <FormField
          label={label}
          htmlFor={`${id}-password`}
          hint={t.setup.passwordHint}
          error={errors.password}
        >
          <Input
            id={`${id}-password`}
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </FormField>
        <StrengthMeter password={password} userInputs={userInputs} />
        <FormField label={confirmLabel} htmlFor={`${id}-confirm`} error={errors.confirm}>
          <Input
            id={`${id}-confirm`}
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
          />
        </FormField>
      </Stack>
    ),
    check: () => {
      const found: typeof errors = {};
      if (password.length < MASTER_PASSWORD_MIN_LENGTH) found.password = t.setup.tooShort;
      else if (score === undefined || score < MASTER_PASSWORD_MIN_SCORE) {
        found.password = t.setup.tooWeak;
      }
      if (!found.password && confirm !== password) found.confirm = t.setup.mismatch;
      setErrors(found);
      return found.password || found.confirm ? undefined : password;
    },
    reset: () => {
      setPassword('');
      setConfirm('');
      setErrors({});
    },
  };
}
