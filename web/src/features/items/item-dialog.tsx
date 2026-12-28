import { useUndoable } from '@ismou-workspace/app-react';
import { ITEMS_MAX } from '@ismou-workspace/pass-contracts';
import {
  isConflict,
  useRememberGenerated,
  useSaveItem,
  useSettings,
} from '@ismou-workspace/pass-contracts/client';
import {
  type DecryptedItem,
  emptyItemContent,
  generate,
  type ItemContent,
  type ItemType,
} from '@ismou-workspace/pass-contracts/vault';
import { ItemForm, useAgo, useItemTitle } from '@ismou-workspace/pass-ui';
import { Button, Dialog, Notice } from '@ismou-workspace/ui';
import { useState } from 'react';
import { useMessages } from '../../translations';
import { useGeneratorOptions } from '../generator/use-generator-options';
import { useUnsaved } from '../lock/unsaved';
import { useItemActions } from './use-item-actions';
import { useVaultItems } from './use-vault-items';

export type ItemDialogTarget =
  | { item: DecryptedItem }
  | { type: ItemType; vaultId?: string; password?: string };

interface Draft {
  content: ItemContent;
  vaultId: string;
}

/** Writes a new item, or changes one; what another device changed meanwhile is never lost. */
export function ItemDialog({ target, onClose }: { target: ItemDialogTarget; onClose: () => void }) {
  const t = useMessages();
  const ago = useAgo();
  const titleOf = useItemTitle();
  const { done } = useUndoable();
  const data = useVaultItems();
  const settings = useSettings();
  const generator = useGeneratorOptions();
  const remember = useRememberGenerated();
  const save = useSaveItem();
  const actions = useItemActions(data.vaults);

  const item = 'item' in target ? target.item : undefined;
  // A new login starts with a password of the generator, shown.
  const [first] = useState(() => {
    if (item) return { content: item.content, vaultId: data.vaultIdOf(item) ?? item.vaultId };
    const { type, vaultId, password } = target as Exclude<
      ItemDialogTarget,
      { item: DecryptedItem }
    >;
    const content = emptyItemContent(type);
    if (content.type === 'login') {
      content.password = password ?? generate(generator.options, generator.language);
    }
    return { content, vaultId: vaultId ?? data.vaults[0]?.id ?? '' };
  });
  const [draft, setDraft] = useState<Draft>(first);
  const [typed, setTyped] = useState(false);
  const [leaving, setLeaving] = useState(false);
  /** What the form shows: mine, or the stored one while it is looked at. */
  const [viewing, setViewing] = useState(false);
  // The stored item an edit is made from: a newer one once a conflict is overridden.
  const latest = data.items.find((one) => one.id === item?.id);
  const conflict = isConflict(save.error);
  useUnsaved(typed);

  const close = () => (typed ? setLeaving(true) : onClose());

  function submit(content: ItemContent, vaultId: string, base = item) {
    if (base) {
      save.mutate(
        { item: base, vaultId, content },
        {
          onSuccess: (saved) => {
            done({
              message: t.toasts.saved,
              undo: () =>
                save.mutateAsync({ item: saved, vaultId: base.vaultId, content: base.content }),
            });
            onClose();
          },
          onError: () => data.refetch(),
        },
      );
      return;
    }
    save.mutate(
      { vaultId, content },
      {
        onSuccess: (saved) => {
          if (content.type === 'login' && content.password === first.content.password) {
            remember(content.password);
          }
          done({
            message: t.toasts.created(titleOf(saved.content)),
            undo: () =>
              actions.change(
                [{ item: saved, change: { trashed: true } }],
                () => ({ trashed: false }),
                () => t.toasts.trashed(1),
              ),
          });
          onClose();
        },
      },
    );
  }

  const shown = viewing && latest ? latest.content : draft.content;
  const full = !item && data.items.length >= ITEMS_MAX;
  const saveMine = () => {
    setViewing(false);
    submit(draft.content, draft.vaultId, latest);
  };

  return (
    <Dialog
      open
      wide
      onClose={close}
      title={item ? t.form.editTitle : t.form.newTitle[first.content.type]}
      actions={
        <>
          <Button onClick={close}>{t.common.cancel}</Button>
          <Button
            type="submit"
            form="pass-item"
            variant="ink"
            busy={save.isPending}
            disabled={viewing || full}
          >
            {item ? t.form.save : t.form.add}
          </Button>
        </>
      }
    >
      {full && <Notice tone="warning">{t.form.full(ITEMS_MAX)}</Notice>}
      {conflict && (
        <Notice tone="warning" title={t.form.conflictTitle}>
          {latest && t.form.conflictText(ago(latest.updatedAt))}
          <span className="mt-2 flex flex-wrap gap-2">
            <Button size="small" onClick={() => setViewing(!viewing)}>
              {viewing ? t.form.backToMine : t.form.viewLatest}
            </Button>
            <Button size="small" onClick={saveMine}>
              {t.form.saveMine}
            </Button>
          </span>
        </Notice>
      )}
      {save.error && !conflict && (
        <Notice
          tone="warning"
          title={t.form.failedTitle}
          action={{ label: t.common.retry, onAct: () => submit(draft.content, draft.vaultId) }}
        >
          {t.form.failedText}
        </Notice>
      )}
      {!settings.isPending && (
        <ItemForm
          // Looking at the stored one, then back: each is its own form.
          key={viewing ? 'latest' : 'mine'}
          id="pass-item"
          initial={shown}
          vaults={data.vaults}
          vaultId={draft.vaultId}
          showPassword={!item}
          generator={generator}
          onChange={(content, vaultId) => {
            if (viewing) return;
            setTyped(true);
            setDraft({ content, vaultId });
          }}
          onSubmit={(content, vaultId) => submit(content, vaultId, item)}
        />
      )}
      {leaving && (
        <Dialog
          open
          onClose={() => setLeaving(false)}
          title={t.form.discard}
          actions={
            <>
              <Button onClick={() => setLeaving(false)}>{t.form.keep}</Button>
              <Button variant="danger" onClick={onClose}>
                {t.form.discardAction}
              </Button>
            </>
          }
        />
      )}
    </Dialog>
  );
}
