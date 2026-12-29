import { useDevicePin, useRemovePin, useSetUpPin } from '@ismou-workspace/pass-contracts/client';
import { PinForm } from '@ismou-workspace/pass-ui';
import {
  Button,
  Dialog,
  GroupTitle,
  Select,
  SettingGroup,
  SettingRow,
  Switch,
} from '@ismou-workspace/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ask } from '../../shared/messaging';
import { local, type Preferences, preferences } from '../../shared/storage';
import { useMessages } from '../../translations';
import { extensionPinStore, STATUS_QUERY_KEY } from '../extension-app';

const AUTO_LOCK_CHOICES = [0, 5, 15, 30, 60, 240, 480];

function PinDialog({ onClose }: { onClose: () => void }) {
  const t = useMessages();
  const setUp = useSetUpPin(extensionPinStore);
  return (
    <Dialog
      open
      onClose={onClose}
      title={t.settings.setPin}
      actions={
        <>
          <Button onClick={onClose}>{t.form.cancel}</Button>
          <Button type="submit" form="popup-pin" variant="ink" busy={setUp.isPending}>
            {t.settings.setPinAction}
          </Button>
        </>
      }
    >
      <PinForm
        id="popup-pin"
        error={setUp.error}
        onSubmit={(pin, password) => setUp.mutate({ pin, password }, { onSuccess: onClose })}
      />
    </Dialog>
  );
}

/** This browser's choices: when Pass locks, how it unlocks, what it offers; the account. */
export function SettingsView({ email, name }: { email: string; name: string }) {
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

  return (
    <div className="grid gap-3 px-2">
      <GroupTitle>{s.locking}</GroupTitle>
      <SettingGroup>
        <SettingRow
          title={s.autoLock}
          end={
            <Select
              shape="pill"
              label={s.autoLock}
              value={String(prefs.data.autoLockMinutes)}
              options={AUTO_LOCK_CHOICES.map((minutes) => ({
                value: String(minutes),
                label: minutes === 0 ? s.atClose : s.after(minutes),
              }))}
              onChange={(value) => save.mutate({ autoLockMinutes: Number(value) })}
            />
          }
        />
        <Switch
          label={s.lockOnIdle}
          checked={prefs.data.lockOnIdle}
          onCheckedChange={(lockOnIdle) => save.mutate({ lockOnIdle })}
        />
        <Switch
          label={s.pin}
          hint={s.pinHint}
          checked={Boolean(pin.data)}
          onCheckedChange={(on) => (on ? setSettingPin(true) : removePin.mutate())}
        />
        {pin.data && <SettingRow title={s.changePin} onAct={() => setSettingPin(true)} />}
      </SettingGroup>
      <p className="text-small">{s.closes}</p>

      <GroupTitle>{s.autofill}</GroupTitle>
      <SettingGroup>
        <Switch
          label={s.suggestions}
          checked={prefs.data.showSuggestions}
          onCheckedChange={(showSuggestions) => save.mutate({ showSuggestions })}
        />
        <Switch
          label={s.offerToSave}
          hint={s.offerToSaveHint}
          checked={prefs.data.offerToSave}
          onCheckedChange={(offerToSave) => save.mutate({ offerToSave })}
        />
        <SettingRow
          title={s.shortcut}
          detail={s.shortcutMac}
          end={<kbd className="font-sans">{s.shortcutKeys}</kbd>}
        />
      </SettingGroup>

      <GroupTitle>{s.account}</GroupTitle>
      <SettingGroup>
        <SettingRow media={{ person: { name } }} title={name} detail={email} />
        <SettingRow danger title={s.signOut} onAct={() => signOut.mutate()} />
      </SettingGroup>
      {settingPin && <PinDialog onClose={() => setSettingPin(false)} />}
    </div>
  );
}
