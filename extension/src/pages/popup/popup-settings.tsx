import { useDevicePin, useRemovePin, useSetUpPin } from '@ismou-workspace/pass-contracts/client';
import { PinSchema, WrongPasswordError } from '@ismou-workspace/pass-contracts/vault';
import {
  Button,
  Caption,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  ErrorAlert,
  FormField,
  Input,
  SelectButton,
  SelectOptions,
  SelectValue,
  SettingsSection,
  Stack,
  SwitchField,
} from '@ismou-workspace/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { ask } from '../../shared/messaging';
import { local, type Preferences, preferences } from '../../shared/storage';
import { useMessages } from '../../translations';
import { extensionPinStore, STATUS_QUERY_KEY } from '../extension-app';

const AUTO_LOCK_CHOICES = [0, 5, 15, 30, 60, 240, 480];

function PinForm({ onDone }: { onDone: () => void }) {
  const t = useMessages();
  const s = t.settings;
  const setUp = useSetUpPin(extensionPinStore);
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const wrong = setUp.error instanceof WrongPasswordError;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!PinSchema.safeParse(pin).success) setError(s.pinInvalid);
    else if (pin !== confirm) setError(s.pinMismatch);
    else {
      setError(undefined);
      setUp.mutate({ pin, password }, { onSuccess: onDone });
    }
  }

  return (
    <Stack asChild gap="sm">
      <form noValidate onSubmit={handleSubmit}>
        <FormField label={s.pinField} htmlFor="pin" error={error}>
          <Input
            id="pin"
            type="password"
            inputMode="numeric"
            value={pin}
            onChange={(event) => setPin(event.target.value)}
            size="sm"
          />
        </FormField>
        <FormField label={s.pinConfirm} htmlFor="pin-confirm">
          <Input
            id="pin-confirm"
            type="password"
            inputMode="numeric"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            size="sm"
          />
        </FormField>
        <FormField
          label={s.password}
          htmlFor="pin-password"
          error={wrong ? s.wrongPassword : undefined}
        >
          <Input
            id="pin-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            size="sm"
          />
        </FormField>
        <ErrorAlert title={s.pinFailed} error={wrong ? null : setUp.error} />
        <div>
          <Button type="submit" size="sm" loading={setUp.isPending} disabled={!password}>
            {s.setPin}
          </Button>
        </div>
      </form>
    </Stack>
  );
}

/** This browser's choices: when Pass locks, how it unlocks, when it suggests; the account. */
export function PopupSettings({ email }: { email: string }) {
  const t = useMessages();
  const s = t.settings;
  const queryClient = useQueryClient();
  const prefs = useQuery({ queryKey: ['preferences'], queryFn: preferences });
  const pin = useDevicePin(extensionPinStore);
  const removePin = useRemovePin(extensionPinStore);
  const [settingPin, setSettingPin] = useState(false);
  const save = useMutation({
    mutationFn: async (patch: Partial<Preferences>) => {
      const next = { ...(await preferences()), ...patch };
      await local.set('preferences', next);
      return next;
    },
    onSuccess: (next) => queryClient.setQueryData(['preferences'], next),
  });
  const signOut = useMutation({
    mutationFn: () => ask('sign-out', {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: STATUS_QUERY_KEY }),
  });
  if (!prefs.data) return null;
  const options = AUTO_LOCK_CHOICES.map((minutes) => ({
    value: String(minutes),
    label: minutes === 0 ? s.never : s.minutes(minutes),
  }));
  const current = options.find((option) => option.value === String(prefs.data.autoLockMinutes));

  return (
    <Stack gap="lg" className="p-4">
      <FormField label={s.autoLock} htmlFor="auto-lock" hint={s.autoLockHint}>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SelectButton id="auto-lock" className="self-start">
              {current && <SelectValue option={current} />}
            </SelectButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <SelectOptions
              value={String(prefs.data.autoLockMinutes)}
              options={options}
              onValueChange={(value) => save.mutate({ autoLockMinutes: Number(value) })}
            />
          </DropdownMenuContent>
        </DropdownMenu>
      </FormField>
      <SwitchField
        id="lock-on-idle"
        label={s.lockOnIdle}
        checked={prefs.data.lockOnIdle}
        onCheckedChange={(lockOnIdle) => save.mutate({ lockOnIdle })}
      />
      <SwitchField
        id="open-on-focus"
        label={s.openOnFocus}
        description={s.openOnFocusHint}
        checked={prefs.data.openOnFocus}
        onCheckedChange={(openOnFocus) => save.mutate({ openOnFocus })}
      />
      <SettingsSection title={s.pin} description={pin.data ? s.pinOn : s.pinOff}>
        {settingPin ? (
          <PinForm onDone={() => setSettingPin(false)} />
        ) : (
          <Stack gap="sm" align="start">
            <Button variant="outline" size="sm" onClick={() => setSettingPin(true)}>
              {s.setPin}
            </Button>
            {pin.data && (
              <Button
                variant="ghost"
                size="sm"
                loading={removePin.isPending}
                onClick={() => removePin.mutate()}
              >
                {s.removePin}
              </Button>
            )}
          </Stack>
        )}
      </SettingsSection>
      <Caption>{s.shortcut}</Caption>
      <SettingsSection title={s.account} description={email}>
        <div>
          <Button
            variant="outline"
            size="sm"
            loading={signOut.isPending}
            onClick={() => signOut.mutate()}
          >
            {s.signOut}
          </Button>
        </div>
      </SettingsSection>
    </Stack>
  );
}
