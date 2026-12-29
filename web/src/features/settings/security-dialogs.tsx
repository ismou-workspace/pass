import { useUndoable } from '@ismou-workspace/app-react';
import {
  useChangePassword,
  useChangeSettings,
  useDeleteEverything,
  useForgetAllPins,
  useNewRecoveryKey,
  useSetUpPin,
} from '@ismou-workspace/pass-contracts/client';
import { WrongPasswordError } from '@ismou-workspace/pass-contracts/vault';
import { PinForm, usePassUiMessages } from '@ismou-workspace/pass-ui';
import { Button, Dialog, Field, Notice } from '@ismou-workspace/ui';
import { type FormEvent, useState } from 'react';
import { useMessages } from '../../translations';
import { useVaultItems } from '../items/use-vault-items';
import { useNewPassword } from '../lock/new-password-fields';
import { RecoveryKeyView } from '../lock/recovery-key-view';
import { useUnsaved } from '../lock/unsaved';
import { useBrowserPinStore } from '../lock/use-pin-store';

/** What a refused request says: a wrong password under its field, anything else in a notice. */
function useRefusal(error: Error | null) {
  const t = useMessages();
  const ui = usePassUiMessages();
  const wrong = error instanceof WrongPasswordError;
  return {
    field: wrong ? ui.lock.wrong : undefined,
    notice: error && !wrong ? <Notice tone="warning" title={t.settings.failed} /> : null,
  };
}

export function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const t = useMessages();
  const m = t.settings;
  const { done } = useUndoable();
  const change = useChangePassword();
  const [current, setCurrent] = useState('');
  const next = useNewPassword({
    password: m.newPassword,
    confirm: t.setup.confirm,
    userInputs: [],
    alwaysMeter: true,
  });
  const refusal = useRefusal(change.error);
  useUnsaved(current !== '');

  function submit(event: FormEvent) {
    event.preventDefault();
    const password = next.check();
    if (!password || !current) return;
    change.mutate(
      { current, next: password },
      {
        onSuccess: () => {
          done({ message: t.recover.changed });
          onClose();
        },
      },
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={m.changeTitle}
      actions={
        <>
          <Button onClick={onClose}>{t.common.cancel}</Button>
          <Button type="submit" form="pass-password" variant="ink" busy={change.isPending}>
            {t.actions.changePassword}
          </Button>
        </>
      }
    >
      <p>{m.changeNotice}</p>
      <form id="pass-password" noValidate onSubmit={submit} className="grid gap-4">
        <Field
          label={m.current}
          type="password"
          autoComplete="current-password"
          value={current}
          error={refusal.field}
          onChange={(event) => setCurrent(event.target.value)}
        />
        {next.fields}
        {refusal.notice}
      </form>
    </Dialog>
  );
}

export function RecoveryKeyDialog({ onClose }: { onClose: () => void }) {
  const t = useMessages();
  const m = t.settings;
  const create = useNewRecoveryKey();
  const change = useChangeSettings();
  const [password, setPassword] = useState('');
  const refusal = useRefusal(create.error);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!password) return;
    create.mutate(password, {
      // The key used to get back in is gone with the old one.
      onSuccess: () =>
        change.mutate(({ recoveryKeyUsedAt: _used, ...settings }) => ({
          ...settings,
          recoveryKeyUsedAt: undefined,
        })),
    });
  }

  if (create.data) {
    return (
      // Shown once: only its own button closes it.
      <Dialog open wide onClose={() => {}} title={t.recoveryKey.title}>
        <RecoveryKeyView recoveryKey={create.data} action={t.common.done} onDone={onClose} />
      </Dialog>
    );
  }
  return (
    <Dialog
      open
      onClose={onClose}
      title={m.newKeyTitle}
      actions={
        <>
          <Button onClick={onClose}>{t.common.cancel}</Button>
          <Button
            type="submit"
            form="pass-new-key"
            variant="ink"
            busy={create.isPending}
            disabled={!password}
          >
            {m.createKey}
          </Button>
        </>
      }
    >
      <p>{m.newKeyNotice}</p>
      <form id="pass-new-key" noValidate onSubmit={submit} className="grid gap-4">
        <Field
          label={m.master}
          type="password"
          autoComplete="current-password"
          value={password}
          error={refusal.field}
          onChange={(event) => setPassword(event.target.value)}
        />
        {refusal.notice}
      </form>
    </Dialog>
  );
}

export function PinDialog({ changing, onClose }: { changing: boolean; onClose: () => void }) {
  const t = useMessages();
  const m = t.settings;
  const { done } = useUndoable();
  const store = useBrowserPinStore();
  const setUp = useSetUpPin(store);
  return (
    <Dialog
      open
      onClose={onClose}
      title={changing ? m.changePin : m.setPinTitle}
      actions={
        <>
          <Button onClick={onClose}>{t.common.cancel}</Button>
          <Button type="submit" form="pass-pin" variant="ink" busy={setUp.isPending}>
            {changing ? m.changePinAction : m.setPin}
          </Button>
        </>
      }
    >
      <PinForm
        id="pass-pin"
        error={setUp.error}
        onSubmit={(pin, password) =>
          setUp.mutate(
            { pin, password },
            {
              onSuccess: () => {
                done({ message: changing ? m.pinChanged : m.pinSet });
                onClose();
              },
            },
          )
        }
      />
    </Dialog>
  );
}

export function RemovePinsDialog({ onClose }: { onClose: () => void }) {
  const t = useMessages();
  const m = t.settings;
  const { done } = useUndoable();
  const store = useBrowserPinStore();
  const forget = useForgetAllPins(store);
  return (
    <Dialog
      open
      onClose={onClose}
      title={m.removePinsTitle}
      actions={
        <>
          <Button onClick={onClose}>{t.common.cancel}</Button>
          <Button
            variant="ink"
            busy={forget.isPending}
            onClick={() =>
              forget.mutate(undefined, {
                onSuccess: () => {
                  done({ message: m.pinsRemoved });
                  onClose();
                },
              })
            }
          >
            {m.remove}
          </Button>
        </>
      }
    >
      <p>{m.removePinsNotice}</p>
      {forget.isError && <Notice tone="warning" title={m.failed} />}
    </Dialog>
  );
}

export function DeleteEverythingDialog({ onClose }: { onClose: () => void }) {
  const t = useMessages();
  const m = t.settings;
  const remove = useDeleteEverything();
  const { items } = useVaultItems();
  const [password, setPassword] = useState('');
  const refusal = useRefusal(remove.error);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (password) remove.mutate(password, { onSuccess: onClose });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={m.deleteTitle}
      actions={
        <>
          <Button onClick={onClose}>{m.keep}</Button>
          <Button
            type="submit"
            form="pass-delete"
            variant="danger"
            busy={remove.isPending}
            disabled={!password}
          >
            {m.deleteEverything}
          </Button>
        </>
      }
    >
      <p>{m.deleteNotice(items.length)}</p>
      <form id="pass-delete" noValidate onSubmit={submit} className="grid gap-4">
        <Field
          label={m.master}
          type="password"
          autoComplete="current-password"
          value={password}
          error={refusal.field}
          onChange={(event) => setPassword(event.target.value)}
        />
        {refusal.notice}
      </form>
    </Dialog>
  );
}
