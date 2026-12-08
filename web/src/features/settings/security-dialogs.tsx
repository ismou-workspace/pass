import { useAppSession } from '@ismou-workspace/app-react';
import {
  type PinStore,
  useChangePassword,
  useDeleteEverything,
  useNewRecoveryKey,
  useSetUpPin,
} from '@ismou-workspace/pass-contracts/client';
import { PinSchema, WrongPasswordError } from '@ismou-workspace/pass-contracts/vault';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorAlert,
  FormField,
  Input,
  Stack,
} from '@ismou-workspace/ui';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { useMessages } from '../../translations';
import { useNewPassword } from '../lock/new-password-fields';
import { RecoveryKit } from '../lock/recovery-kit';

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The master password, asked again before something sensitive. */
function CurrentPassword({
  label,
  value,
  onChange,
  wrong,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  wrong: boolean;
}) {
  const t = useMessages();
  const id = useId();
  return (
    <FormField label={label} htmlFor={id} error={wrong ? t.transfer.wrongPassword : undefined}>
      <Input
        id={id}
        type="password"
        autoComplete="current-password"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </FormField>
  );
}

function Shell({ open, onOpenChange, children }: DialogProps & { children: ReactNode }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">{children}</DialogContent>
    </Dialog>
  );
}

function PinForm({ store, onDone }: { store: PinStore; onDone: () => void }) {
  const t = useMessages();
  const s = t.settings.unlock;
  const id = useId();
  const setUp = useSetUpPin(store);
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ pin?: string; confirm?: string }>({});
  const wrong = setUp.error instanceof WrongPasswordError;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found: typeof errors = {};
    if (!PinSchema.safeParse(pin).success) found.pin = s.pinInvalid;
    else if (confirm !== pin) found.confirm = s.pinMismatch;
    setErrors(found);
    if (!found.pin && !found.confirm) setUp.mutate({ pin, password }, { onSuccess: onDone });
  }

  return (
    <Stack asChild gap="lg">
      <form noValidate onSubmit={handleSubmit}>
        <DialogHeader>
          <DialogTitle>{s.pinTitle}</DialogTitle>
          <DialogDescription>{s.pinDescription}</DialogDescription>
        </DialogHeader>
        <FormField label={s.pinField} htmlFor={`${id}-pin`} error={errors.pin}>
          <Input
            id={`${id}-pin`}
            type="password"
            inputMode="numeric"
            autoComplete="off"
            value={pin}
            onChange={(event) => setPin(event.target.value)}
            autoFocus
          />
        </FormField>
        <FormField label={s.pinConfirm} htmlFor={`${id}-confirm`} error={errors.confirm}>
          <Input
            id={`${id}-confirm`}
            type="password"
            inputMode="numeric"
            autoComplete="off"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
          />
        </FormField>
        <CurrentPassword
          label={s.passwordField}
          value={password}
          onChange={setPassword}
          wrong={wrong}
        />
        <ErrorAlert title={s.pinFailed} error={wrong ? null : setUp.error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t.common.cancel}</Button>
          </DialogClose>
          <Button type="submit" loading={setUp.isPending} disabled={!password}>
            {s.setPin}
          </Button>
        </DialogFooter>
      </form>
    </Stack>
  );
}

/** Sets this browser's PIN, the master password proving it is the person. */
export function PinDialog({ store, ...props }: DialogProps & { store: PinStore }) {
  return (
    <Shell {...props}>
      <PinForm store={store} onDone={() => props.onOpenChange(false)} />
    </Shell>
  );
}

function ChangePasswordForm({ onDone }: { onDone: () => void }) {
  const t = useMessages();
  const p = t.settings.password;
  const { account } = useAppSession();
  const change = useChangePassword();
  const [current, setCurrent] = useState('');
  const next = useNewPassword({
    label: p.next,
    confirmLabel: p.confirm,
    userInputs: [account.email, account.name],
  });
  const wrong = change.error instanceof WrongPasswordError;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const chosen = next.check();
    if (chosen) change.mutate({ current, next: chosen }, { onSuccess: onDone });
  }

  return (
    <Stack asChild gap="lg">
      <form noValidate onSubmit={handleSubmit}>
        <DialogHeader>
          <DialogTitle>{p.changeTitle}</DialogTitle>
          <DialogDescription>{p.description}</DialogDescription>
        </DialogHeader>
        <CurrentPassword label={p.current} value={current} onChange={setCurrent} wrong={wrong} />
        {next.fields}
        <ErrorAlert title={p.failed} error={wrong ? null : change.error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t.common.cancel}</Button>
          </DialogClose>
          <Button type="submit" loading={change.isPending} disabled={!current}>
            {p.change}
          </Button>
        </DialogFooter>
      </form>
    </Stack>
  );
}

export function ChangePasswordDialog(props: DialogProps) {
  return (
    <Shell {...props}>
      <ChangePasswordForm onDone={() => props.onOpenChange(false)} />
    </Shell>
  );
}

function NewRecoveryKeyForm({ onDone }: { onDone: () => void }) {
  const t = useMessages();
  const p = t.settings.password;
  const make = useNewRecoveryKey();
  const [password, setPassword] = useState('');
  const wrong = make.error instanceof WrongPasswordError;

  if (make.data) {
    return (
      <Stack gap="lg">
        <DialogHeader>
          <DialogTitle>{t.recoveryKit.heading}</DialogTitle>
        </DialogHeader>
        <RecoveryKit recoveryKey={make.data} onDone={onDone} doneLabel={t.common.done} />
      </Stack>
    );
  }
  return (
    <Stack asChild gap="lg">
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          make.mutate(password);
        }}
      >
        <DialogHeader>
          <DialogTitle>{p.newKitTitle}</DialogTitle>
          <DialogDescription>{p.newKitDescription}</DialogDescription>
        </DialogHeader>
        <CurrentPassword label={p.current} value={password} onChange={setPassword} wrong={wrong} />
        <ErrorAlert title={p.failed} error={wrong ? null : make.error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t.common.cancel}</Button>
          </DialogClose>
          <Button type="submit" loading={make.isPending} disabled={!password}>
            {p.newKit}
          </Button>
        </DialogFooter>
      </form>
    </Stack>
  );
}

export function NewRecoveryKeyDialog(props: DialogProps) {
  return (
    <Shell {...props}>
      <NewRecoveryKeyForm onDone={() => props.onOpenChange(false)} />
    </Shell>
  );
}

function DeleteEverythingForm() {
  const t = useMessages();
  const d = t.settings.danger;
  const remove = useDeleteEverything();
  const [password, setPassword] = useState('');
  const wrong = remove.error instanceof WrongPasswordError;

  return (
    <Stack asChild gap="lg">
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          remove.mutate(password);
        }}
      >
        <DialogHeader>
          <DialogTitle>{d.deleteTitle}</DialogTitle>
          <DialogDescription>{d.deleteDescription}</DialogDescription>
        </DialogHeader>
        <CurrentPassword label={d.confirm} value={password} onChange={setPassword} wrong={wrong} />
        <ErrorAlert title={d.failed} error={wrong ? null : remove.error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t.common.cancel}</Button>
          </DialogClose>
          <Button type="submit" variant="danger" loading={remove.isPending} disabled={!password}>
            {d.delete}
          </Button>
        </DialogFooter>
      </form>
    </Stack>
  );
}

/** Deletes the whole vault, the master password confirming it. */
export function DeleteEverythingDialog(props: DialogProps) {
  return (
    <Shell {...props}>
      <DeleteEverythingForm />
    </Shell>
  );
}
