import { useUndoable } from '@ismou-workspace/app-react';
import { useCheckPassword } from '@ismou-workspace/pass-contracts/client';
import { WrongPasswordError } from '@ismou-workspace/pass-contracts/vault';
import { usePassUiMessages } from '@ismou-workspace/pass-ui';
import { Button, Dialog, Field, Notice, Radio } from '@ismou-workspace/ui';
import { type FormEvent, useState } from 'react';
import { useMessages } from '../../translations';
import { useVaultItems } from '../items/use-vault-items';
import { downloadText } from './download';
import { toCsv, toPassJson } from './exporters';

/** Writes every item into a file that isn't encrypted: the master password each time. */
export function ExportDialog({ onClose }: { onClose: () => void }) {
  const t = useMessages();
  const ui = usePassUiMessages();
  const m = t.transfer;
  const { done } = useUndoable();
  const data = useVaultItems();
  const check = useCheckPassword();
  const [kind, setKind] = useState<'json' | 'csv'>('json');
  const [password, setPassword] = useState('');
  const [missing, setMissing] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    setMissing(!password);
    if (!password || data.pending) return;
    check.mutate(password, {
      onSuccess: () => {
        const day = new Date().toISOString().slice(0, 10);
        if (kind === 'json') {
          const text = toPassJson(data.vaults, data.items, data.vaultIdOf);
          downloadText(`pass-${day}.json`, text, 'application/json');
        } else {
          downloadText(`pass-${day}.csv`, toCsv(data.items), 'text/csv');
        }
        done({ message: m.exported });
        onClose();
      },
    });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={m.exportTitle}
      actions={
        <>
          <Button onClick={onClose}>{t.common.cancel}</Button>
          <Button
            type="submit"
            form="pass-export"
            variant="ink"
            busy={check.isPending}
            disabled={data.pending}
          >
            {m.export}
          </Button>
        </>
      }
    >
      <Notice tone="warning" title={m.warning} />
      <form id="pass-export" noValidate onSubmit={submit} className="grid gap-4">
        <fieldset className="grid gap-1">
          <legend className="font-medium">{m.kind}</legend>
          {(['json', 'csv'] as const).map((value) => (
            <Radio
              key={value}
              name="pass-export-kind"
              checked={kind === value}
              onChange={() => setKind(value)}
            >
              <span className="block">{value === 'json' ? m.json : m.csv}</span>
              <small className="block text-grey text-small">
                {value === 'json' ? m.jsonText : m.csvText}
              </small>
            </Radio>
          ))}
        </fieldset>
        <Field
          label={t.settings.master}
          type="password"
          autoComplete="current-password"
          value={password}
          error={
            missing && !password
              ? ui.lock.enter
              : check.error instanceof WrongPasswordError
                ? ui.lock.wrong
                : undefined
          }
          onChange={(event) => setPassword(event.target.value)}
        />
        {check.error && !(check.error instanceof WrongPasswordError) && (
          <Notice tone="warning" title={t.settings.failed} />
        )}
      </form>
    </Dialog>
  );
}
