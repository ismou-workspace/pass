import {
  useCheckPassword,
  useImportItems,
  useSaveItem,
} from '@ismou-workspace/pass-contracts/client';
import {
  ITEM_TYPES,
  type ItemType,
  WrongPasswordError,
} from '@ismou-workspace/pass-contracts/vault';
import { ItemTypeIcon, usePassUiMessages } from '@ismou-workspace/pass-ui';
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
import { useMutation } from '@tanstack/react-query';
import { type FormEvent, useMemo, useState } from 'react';
import { useMessages } from '../../translations';
import { useVaultItems } from '../items/use-vault-items';
import { downloadText } from './download';
import { toCsv, toPassJson } from './exporters';
import { planImport } from './import-plan';
import { type ImportResult, parseImport, UnreadableImportError } from './importers';

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function ImportForm({ onDone }: { onDone: () => void }) {
  const t = useMessages();
  const m = t.transfer;
  const ui = usePassUiMessages();
  const { vaults, items } = useVaultItems();
  const importItems = useImportItems();
  const saveItem = useSaveItem();
  const [result, setResult] = useState<ImportResult>();
  const [readError, setReadError] = useState<string>();
  const [vaultId, setVaultId] = useState(vaults[0]?.id ?? '');
  const [kind, setKind] = useState<ItemType | 'all'>('all');
  const [done, setDone] = useState(0);
  const picker = useFilePicker({
    onPick: async ([picked]) => {
      if (!picked) return;
      setResult(undefined);
      setKind('all');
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
  // What the file holds by kind: one kind can be imported alone.
  const kinds = ITEM_TYPES.filter((type) => result?.items.some((item) => item.type === type));
  const chosen = kind !== 'all' && kinds.includes(kind) ? kind : 'all';
  const wanted = useMemo(
    () =>
      chosen === 'all'
        ? (result?.items ?? [])
        : (result?.items ?? []).filter((item) => item.type === chosen),
    [result, chosen],
  );
  const count = wanted.length;
  const plan = useMemo(() => planImport(wanted, items), [wanted, items]);
  const toCreate = plan.create.length;
  const passkeyCount = plan.passkeys.reduce((total, { added }) => total + added.length, 0);
  const run = useMutation({
    mutationFn: async () => {
      if (toCreate > 0)
        await importItems.mutateAsync({ vaultId, contents: plan.create, onProgress: setDone });
      for (const { item, added } of plan.passkeys) {
        if (item.content.type !== 'login') continue;
        await saveItem.mutateAsync({
          item,
          vaultId: item.vaultId,
          content: { ...item.content, passkeys: [...item.content.passkeys, ...added] },
        });
      }
    },
    onSuccess: onDone,
  });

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
        <Stack gap="xs">
          <Text>{count > 0 ? m.found(count, t.formats[result.format]) : m.nothingFound}</Text>
          {plan.existing > 0 && <Text muted>{m.existing(plan.existing)}</Text>}
          {passkeyCount > 0 && <Text muted>{m.passkeysAdded(passkeyCount)}</Text>}
        </Stack>
      )}
      {kinds.length > 1 && (
        <FormField label={m.what} htmlFor="import-kind">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <SelectButton id="import-kind" className="self-start">
                <SelectValue
                  option={
                    chosen === 'all'
                      ? { label: m.allKinds }
                      : { label: ui.items.plural[chosen], icon: <ItemTypeIcon type={chosen} /> }
                  }
                />
              </SelectButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <SelectOptions
                value={chosen}
                onValueChange={(next) => setKind(next as ItemType | 'all')}
                options={[
                  { value: 'all', label: m.allKinds },
                  ...kinds.map((each) => ({
                    value: each,
                    label: ui.items.plural[each],
                    icon: <ItemTypeIcon type={each} />,
                  })),
                ]}
              />
            </DropdownMenuContent>
          </DropdownMenu>
        </FormField>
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
      <ErrorAlert title={m.failed} error={run.error} />
      {picker.input}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="outline">{t.common.cancel}</Button>
        </DialogClose>
        <Button
          disabled={(toCreate === 0 && passkeyCount === 0) || !vaultId}
          loading={run.isPending}
          onClick={() => run.mutate()}
        >
          {run.isPending && toCreate > 0
            ? m.importing(done, toCreate)
            : toCreate > 0
              ? m.import(toCreate)
              : m.addPasskeys(passkeyCount)}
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
