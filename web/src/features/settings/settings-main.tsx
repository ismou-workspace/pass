import { useUndoable } from '@ismou-workspace/app-react';
import {
  useChangeSettings,
  useDevicePin,
  useRemovePin,
  useSettings,
} from '@ismou-workspace/pass-contracts/client';
import { DEFAULT_SETTINGS, type SettingsContent } from '@ismou-workspace/pass-contracts/vault';
import { Button, Field, Select, SettingGroup, SettingRow, Switch } from '@ismou-workspace/ui';
import { useEffect, useState } from 'react';
import { useMessages } from '../../translations';
import {
  AUTO_LOCK_CHOICES,
  readAutoLockMinutes,
  writeAutoLockMinutes,
} from '../lock/device-stores';
import { useBrowserPinStore } from '../lock/use-pin-store';
import type { SettingsPageId } from './use-settings-location';

export type SettingsDialog =
  | 'password'
  | 'recovery'
  | 'pin'
  | 'change-pin'
  | 'remove-pins'
  | 'import'
  | 'export'
  | 'delete';

interface Props {
  framed: boolean;
  open: (page: SettingsPageId) => void;
  onDialog: (dialog: SettingsDialog) => void;
}

/** What the encrypted settings hold, and the way to change it; nothing to change while locked. */
interface Access {
  content: SettingsContent;
  save?: (change: (current: SettingsContent) => SettingsContent) => void;
}

export function UnlockedSettings(props: Props) {
  const t = useMessages();
  const { done } = useUndoable();
  const settings = useSettings();
  const change = useChangeSettings();
  return (
    <Rows
      {...props}
      content={settings.data?.content ?? DEFAULT_SETTINGS}
      save={
        settings.data
          ? (next) =>
              change.mutate(next, {
                onSuccess: () => done({ message: t.settings.saved }),
                onError: () => done({ message: t.settings.failed }),
              })
          : undefined
      }
    />
  );
}

/** Locked: the same rows, what needs the vault off. */
export function LockedSettings(props: Props) {
  return <Rows {...props} content={DEFAULT_SETTINGS} locked />;
}

function Rows({
  framed,
  open,
  onDialog,
  content,
  save,
  locked = false,
}: Props & Access & { locked?: boolean }) {
  const t = useMessages();
  const m = t.settings;
  const store = useBrowserPinStore();
  const pin = useDevicePin(store);
  const removePin = useRemovePin(store);
  const [minutes, setMinutes] = useState(readAutoLockMinutes);

  const act = (title: string, detail: string, label: string, dialog: SettingsDialog) => (
    <SettingRow
      key={dialog}
      title={title}
      detail={detail}
      disabled={locked}
      end={
        <Button size="small" disabled={locked} onClick={() => onDialog(dialog)}>
          {label}
        </Button>
      }
    />
  );

  return (
    <>
      <SettingGroup label={m.security}>
        {act(m.master, m.masterText, m.change, 'password')}
        {act(m.newKey, m.newKeyText, m.create, 'recovery')}
      </SettingGroup>

      <div className="grid grid-cols-1 gap-2">
        {framed && <p className="px-7 text-small">{m.onThisDeviceLine}</p>}
        <SettingGroup label={m.device}>
          <Switch
            key="pin"
            label={m.pin}
            hint={m.pinText}
            disabled={locked || pin.isPending}
            checked={Boolean(pin.data)}
            onCheckedChange={(on) => (on ? onDialog('pin') : removePin.mutate())}
          />
          {pin.data && act(m.changePin, m.changePinText, m.change, 'change-pin')}
          <SettingRow
            key="lock"
            title={m.autoLock}
            detail={m.autoLockText}
            end={
              <Select
                shape="pill"
                label={m.autoLock}
                value={String(minutes)}
                options={AUTO_LOCK_CHOICES.map((choice) => ({
                  value: String(choice),
                  label: m.delay(choice),
                }))}
                onChange={(value) => {
                  writeAutoLockMinutes(Number(value));
                  setMinutes(Number(value));
                }}
              />
            }
          />
          {act(m.removePins, m.removePinsText, m.remove, 'remove-pins')}
        </SettingGroup>
      </div>

      <SettingGroup label={m.autofill}>
        <SettingRow
          key="browser"
          title={m.browser}
          detail={m.browserText}
          onOpen={() => open('extension')}
        />
        <SettingRow key="phone" title={m.phone} detail={m.phoneText} onOpen={() => open('phone')} />
        <SettingRow
          key="never"
          title={m.neverSaved}
          detail={locked ? undefined : m.sites(content.neverSave.length)}
          disabled={locked}
          onOpen={() => open('never-saved')}
        />
      </SettingGroup>

      <SettingGroup label={m.accounts}>
        <SuggestedEmail
          key="email"
          value={content.signUpEmail}
          disabled={!save}
          onSave={(signUpEmail) => save?.((current) => ({ ...current, signUpEmail }))}
        />
        <Switch
          key="icons"
          label={m.icons}
          hint={m.iconsText}
          disabled={!save}
          checked={content.siteIcons}
          onCheckedChange={(siteIcons) => save?.((current) => ({ ...current, siteIcons }))}
        />
      </SettingGroup>

      <SettingGroup label={m.data}>
        {act(m.import, m.importText, m.import, 'import')}
        {act(m.export, m.exportText, m.export, 'export')}
        <SettingRow
          key="delete"
          title={m.deleteAll}
          detail={m.deleteAllText}
          disabled={locked}
          danger
          end={
            <Button
              size="small"
              variant="danger"
              disabled={locked}
              onClick={() => onDialog('delete')}
            >
              {m.delete}
            </Button>
          }
        />
      </SettingGroup>
    </>
  );
}

/** The email sign-ups are offered, saved when the field is left. */
function SuggestedEmail({
  value,
  disabled,
  onSave,
}: {
  value: string;
  disabled: boolean;
  onSave: (value: string) => void;
}) {
  const t = useMessages();
  const m = t.settings;
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => {
    const next = text.trim();
    if (next !== value) onSave(next);
  };
  return (
    <form
      className="py-3"
      onSubmit={(event) => {
        event.preventDefault();
        commit();
      }}
    >
      <Field
        label={m.suggestedEmail}
        help={m.suggestedEmailText}
        type="email"
        autoComplete="off"
        maxLength={500}
        disabled={disabled}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
      />
    </form>
  );
}
