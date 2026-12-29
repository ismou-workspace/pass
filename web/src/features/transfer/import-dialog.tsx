import { ApiError } from '@ismou-workspace/app-client';
import { useUndoable } from '@ismou-workspace/app-react';
import { ITEMS_QUERY_KEY, useUnlockedKey } from '@ismou-workspace/pass-contracts/client';
import { ITEM_TYPES, type ItemContentInput } from '@ismou-workspace/pass-contracts/vault';
import { usePassUiMessages, VaultSelect } from '@ismou-workspace/pass-ui';
import { Button, Check, Dialog, Drop, Notice, Progress } from '@ismou-workspace/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useMessages } from '../../translations';
import { useVaultItems } from '../items/use-vault-items';
import { useUnsaved } from '../lock/unsaved';
import { type ImportResult, parseImport, UnreadableImportError } from './importers';
import {
  type ImportJournal,
  newJournal,
  planContents,
  planSize,
  runImport,
  undoImport,
} from './use-import';

type Step =
  | { name: 'choose' }
  | { name: 'reading' }
  | { name: 'encrypted' }
  | { name: 'nothing'; file: string }
  | { name: 'preview'; result: ImportResult }
  | { name: 'running'; result: ImportResult; done: number; total: number }
  | {
      name: 'stopped';
      result: ImportResult;
      done: number;
      total: number;
      /** The server took the file too large (a proxy in front of it may do so). */
      refused: boolean;
    };

const typeOf = (content: ItemContentInput) => content.type ?? 'login';

/** Reads another manager's export on this device and writes it into a vault. */
export function ImportDialog({ file, onClose }: { file?: File; onClose: () => void }) {
  const t = useMessages();
  const ui = usePassUiMessages();
  const m = t.transfer;
  const key = useUnlockedKey();
  const queryClient = useQueryClient();
  const data = useVaultItems();
  const { done: say } = useUndoable();
  const [step, setStep] = useState<Step>({ name: 'choose' });
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [vaultId, setVaultId] = useState<string>();
  const journal = useRef<ImportJournal>(newJournal());
  const input = useRef<HTMLInputElement>(null);
  const running = step.name === 'running';
  // The automatic lock waits for an import under way.
  useUnsaved(running);
  useEffect(() => {
    if (!running) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [running]);

  const read = useCallback(async (chosen: File) => {
    setStep({ name: 'reading' });
    journal.current = newJournal();
    try {
      const result = parseImport(chosen.name, new Uint8Array(await chosen.arrayBuffer()));
      setStep(
        result.items.length > 0
          ? { name: 'preview', result }
          : { name: 'nothing', file: chosen.name },
      );
    } catch (error) {
      setStep(
        error instanceof UnreadableImportError && error.encrypted
          ? { name: 'encrypted' }
          : { name: 'nothing', file: chosen.name },
      );
    }
  }, []);
  useEffect(() => {
    if (file) void read(file);
  }, [file, read]);

  const result = 'result' in step ? step.result : undefined;
  const types = new Set<string>(ITEM_TYPES.filter((type) => !left.has(type)));
  const plan = result && planContents(result.items, data.items, types);
  const target = vaultId ?? data.vaults[0]?.id;

  async function run(current: ImportResult) {
    if (!target) return;
    // What the vault holds now: an earlier try may have written part of the file.
    await queryClient.refetchQueries({ queryKey: ITEMS_QUERY_KEY });
    const items = queryClient.getQueryData<{ items: typeof data.items }>(ITEMS_QUERY_KEY)?.items;
    const next = planContents(current.items, items ?? data.items, types);
    const total = planSize(next);
    let done = 0;
    setStep({ name: 'running', result: current, done, total });
    try {
      await runImport({
        key,
        vaultId: target,
        plan: next,
        journal: journal.current,
        onProgress: (count) => {
          done = count;
          setStep({ name: 'running', result: current, done, total });
        },
      });
    } catch (error) {
      const refused = error instanceof ApiError && error.status === 413;
      setStep({ name: 'stopped', result: current, done, total, refused });
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ITEMS_QUERY_KEY });
    const written = journal.current;
    say({
      message: m.imported(written.created.length + written.changed.length),
      undo: async () => {
        await undoImport(key, written);
        await queryClient.invalidateQueries({ queryKey: ITEMS_QUERY_KEY });
      },
    });
    onClose();
  }

  // Cancel while choosing or previewing; Close once a run has stopped.
  const close = (
    <Button onClick={onClose}>{step.name === 'stopped' ? m.close : t.common.cancel}</Button>
  );
  const title =
    step.name === 'preview'
      ? m.previewTitle(step.result.items.length)
      : step.name === 'running'
        ? m.running(step.done, step.total)
        : step.name === 'stopped'
          ? m.stopped
          : step.name === 'encrypted'
            ? m.encrypted
            : step.name === 'nothing'
              ? m.nothing
              : m.importTitle;

  function importLabel() {
    if (!plan || planSize(plan) === 0) return m.nothingNew;
    return plan.create.length > 0
      ? m.importItems(plan.create.length)
      : m.addPasskeys(plan.passkeys.length);
  }

  return (
    <Dialog
      open
      wide
      title={title}
      // Nothing closes an import under way.
      onClose={running ? () => {} : onClose}
      actions={
        running ? undefined : (
          <>
            {close}
            {step.name === 'preview' && (
              <Button
                variant="ink"
                disabled={!plan || planSize(plan) === 0}
                onClick={() => void run(step.result)}
              >
                {importLabel()}
              </Button>
            )}
            {step.name === 'stopped' && (
              <Button variant="ink" onClick={() => void run(step.result)}>
                {m.tryAgain}
              </Button>
            )}
          </>
        )
      }
    >
      {(step.name === 'choose' || step.name === 'reading') && (
        <>
          <p>{m.chooseText}</p>
          {/* biome-ignore lint/a11y/noStaticElementInteractions: the button inside does the same. */}
          <div
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              event.stopPropagation();
              const dropped = event.dataTransfer.files[0];
              if (dropped) void read(dropped);
            }}
          >
            {/* The zone's own title says where the file goes: no second line of it. */}
            <Drop>
              <Button busy={step.name === 'reading'} onClick={() => input.current?.click()}>
                {m.choose}
              </Button>
              <p>{m.formats}</p>
              <input
                ref={input}
                type="file"
                hidden
                aria-label={m.choose}
                accept=".json,.csv,.zip"
                onChange={(event) => {
                  const chosen = event.target.files?.[0];
                  if (chosen) void read(chosen);
                  event.target.value = '';
                }}
              />
            </Drop>
          </div>
        </>
      )}
      {step.name === 'preview' && plan && (
        <>
          <p>
            {[
              m.format(m.formatNames[step.result.format]),
              plan.existing > 0 && m.duplicates(plan.existing),
              plan.passkeys.length > 0 && m.passkeys(plan.passkeys.length),
            ]
              .filter(Boolean)
              .join(' ')}
          </p>
          <fieldset className="grid gap-1">
            <legend className="font-medium">{m.what}</legend>
            {ITEM_TYPES.map((type) => {
              const count = step.result.items.filter((item) => typeOf(item) === type).length;
              if (count === 0) return null;
              return (
                <Check
                  key={type}
                  checked={!left.has(type)}
                  onChange={(event) => {
                    const next = new Set(left);
                    if (event.target.checked) next.delete(type);
                    else next.add(type);
                    setLeft(next);
                  }}
                >
                  {`${ui.items.plural[type]} (${count})`}
                </Check>
              );
            })}
          </fieldset>
          {target && (
            <VaultSelect label={m.into} vaults={data.vaults} value={target} onChange={setVaultId} />
          )}
        </>
      )}
      {step.name === 'running' && (
        <>
          <Progress
            label={m.running(step.done, step.total)}
            value={(step.done / Math.max(1, step.total)) * 100}
          />
          <p>{m.keepOpen}</p>
        </>
      )}
      {step.name === 'stopped' && (
        <Notice
          tone="warning"
          title={step.refused ? m.tooLarge : m.stoppedText(step.done, step.total)}
        />
      )}
      {step.name === 'encrypted' && <p>{m.encryptedText}</p>}
      {step.name === 'nothing' && <p>{m.nothingText(step.file)}</p>}
    </Dialog>
  );
}
