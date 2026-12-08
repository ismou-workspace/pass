import { useCheckPassword, useImportItems } from '@ismou-workspace/pass-contracts/client';
import { WrongPasswordError } from '@ismou-workspace/pass-contracts/vault';
import {
  Button,
  ColorDot,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  ErrorAlert,
  FormField,
  Input,
  SegmentedControl,
  SelectButton,
  SelectOptions,
  SelectValue,
  Stack,
  Text,
  useFilePicker,
} from '@ismou-workspace/ui';
import { type FormEvent, useState } from 'react';
import { useMessages } from '../../translations';
import { useVaultItems } from '../items/use-vault-items';
import { downloadText } from './download';
import { toCsv, toPassJson } from './exporters';
import { type ImportResult, parseImport, UnreadableImportError } from './importers';

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function ImportForm({ onDone }: { onDone: () => void }) {
  const t = useMessages();
  const m = t.transfer;
  const { vaults } = useVaultItems();
  const importItems = useImportItems();
  const [result, setResult] = useState<ImportResult>();
  const [readError, setReadError] = useState<string>();
  const [vaultId, setVaultId] = useState(vaults[0]?.id ?? '');
  const [done, setDone] = useState(0);
  const picker = useFilePicker({
    onPick: async ([picked]) => {
      if (!picked) return;
      setResult(undefined);
      setReadError(undefined);
      try {
        const bytes = new Uint8Array(await picked.file.arrayBuffer());
        setResult(parseImport(picked.file.name, bytes));
      } catch (error) {
        setReadError(error instanceof UnreadableImportError ? m.unreadable : String(error));
      }
    },
  });
  const options = vaults.map((vault) => ({
    value: vault.id,
    label: vault.content.name,
    icon: <ColorDot color={vault.content.color} />,
  }));
  const current = options.find((option) => option.value === vaultId);
  const count = result?.items.length ?? 0;

  return (
    <Stack gap="lg">
      <DialogHeader>
        <DialogTitle>{m.importTitle}</DialogTitle>
        <DialogDescription>{m.importDescription}</DialogDescription>
      </DialogHeader>
      <div>
        <Button variant="outline" onClick={picker.open}>
          {m.chooseFile}
        </Button>
      </div>
      {readError && <Text muted>{readError}</Text>}
      {result && (
        <Text>{count > 0 ? m.found(count, t.formats[result.format]) : m.nothingFound}</Text>
      )}
      {current && options.length > 1 && (
        <FormField label={m.into} htmlFor="import-vault">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <SelectButton id="import-vault" className="self-start">
                <SelectValue option={current} />
              </SelectButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <SelectOptions value={vaultId} options={options} onValueChange={setVaultId} />
            </DropdownMenuContent>
          </DropdownMenu>
        </FormField>
      )}
      <ErrorAlert title={m.failed} error={importItems.error} />
      {picker.input}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="outline">{t.common.cancel}</Button>
        </DialogClose>
        <Button
          disabled={count === 0 || !vaultId}
          loading={importItems.isPending}
          onClick={() =>
            result &&
            importItems.mutate(
              { vaultId, contents: result.items, onProgress: setDone },
              { onSuccess: onDone },
            )
          }
        >
          {importItems.isPending ? m.importing(done, count) : m.import(count)}
        </Button>
      </DialogFooter>
    </Stack>
  );
}

/** Imports another manager's export (or Pass' own), read in the browser, into a vault. */
export function ImportDialog({ open, onOpenChange }: DialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <ImportForm onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

type ExportFormat = 'json' | 'csv';

function ExportForm({ onDone }: { onDone: () => void }) {
  const t = useMessages();
  const m = t.transfer;
  const { items, vaults, vaultIdOf } = useVaultItems();
  const check = useCheckPassword();
  const [format, setFormat] = useState<ExportFormat>('json');
  const [password, setPassword] = useState('');
  const wrong = check.error instanceof WrongPasswordError;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    check.mutate(password, {
      onSuccess: () => {
        const day = new Date().toISOString().slice(0, 10);
        if (format === 'json') {
          downloadText(
            `pass-${day}.json`,
            toPassJson(vaults, items, vaultIdOf),
            'application/json',
          );
        } else {
          downloadText(`pass-${day}.csv`, toCsv(items), 'text/csv');
        }
        onDone();
      },
    });
  }

  return (
    <Stack asChild gap="lg">
      <form noValidate onSubmit={handleSubmit}>
        <DialogHeader>
          <DialogTitle>{m.exportTitle}</DialogTitle>
          <DialogDescription>{m.exportDescription}</DialogDescription>
        </DialogHeader>
        <FormField label={m.format} htmlFor="export-format">
          <SegmentedControl<ExportFormat>
            id="export-format"
            label={m.format}
            value={format}
            onValueChange={setFormat}
            options={[
              { value: 'json', label: 'JSON' },
              { value: 'csv', label: 'CSV' },
            ]}
          />
        </FormField>
        <Text muted>{format === 'json' ? m.json : m.csv}</Text>
        <FormField
          label={m.password}
          htmlFor="export-password"
          error={wrong ? m.wrongPassword : undefined}
        >
          <Input
            id="export-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </FormField>
        <ErrorAlert title={m.exportFailed} error={wrong ? null : check.error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t.common.cancel}</Button>
          </DialogClose>
          <Button type="submit" loading={check.isPending} disabled={!password}>
            {m.exportButton}
          </Button>
        </DialogFooter>
      </form>
    </Stack>
  );
}

/** Downloads the vault in the clear, after the master password. */
export function ExportDialog({ open, onOpenChange }: DialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <ExportForm onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
