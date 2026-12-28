import {
  ITEMS_QUERY_KEY,
  isConflict,
  useSaveItem,
  type VaultItems,
} from '@ismou-workspace/pass-contracts/client';
import { DEFAULT_GENERATOR_OPTIONS, type ItemContent } from '@ismou-workspace/pass-contracts/vault';
import { ItemForm, useAgo } from '@ismou-workspace/pass-ui';
import { Button, Notice } from '@ismou-workspace/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { type Draft, session } from '../../shared/storage';
import { useMessages } from '../../translations';
import { useGeneratorOptions } from './popup-generator';
import {
  type PopupVaultData,
  refreshBackground,
  useLanguage,
  useRemember,
} from './use-popup-vault';

const FORM = 'popup-item';

/**
 * A new item, or a change, in one column. What is typed is kept until saved, cancelled or
 * locked: a click outside closes the window.
 */
export function FormView({
  draft,
  vault,
  site,
  onDone,
}: {
  draft: Draft;
  vault: PopupVaultData;
  /** The current tab's host, for the history of what is generated. */
  site: string;
  /** The saved item's id; none when cancelled. */
  onDone: (itemId?: string) => void;
}) {
  const t = useMessages().form;
  const ago = useAgo();
  const queryClient = useQueryClient();
  const save = useSaveItem();
  const language = useLanguage();
  const remember = useRemember(site);
  const [options, setOptions] = useGeneratorOptions(vault.settings.generator);
  const item = vault.items.find((candidate) => candidate.id === draft.itemId);
  const typed = useRef<{ content: ItemContent; vaultId: string }>(draft);
  const [newer, setNewer] = useState<string>();

  const finish = async (itemId?: string) => {
    await session.remove('draft');
    onDone(itemId);
  };
  const submit = (content: ItemContent, vaultId: string, from = item) => {
    typed.current = { content, vaultId };
    save.mutate(
      { item: from, vaultId, content },
      {
        onSuccess: (saved) => {
          refreshBackground();
          void finish(saved.id);
        },
        onError: async (error) => {
          if (!isConflict(error)) return;
          await queryClient.refetchQueries({ queryKey: ITEMS_QUERY_KEY });
          const latest = queryClient
            .getQueryData<VaultItems>(ITEMS_QUERY_KEY)
            ?.items.find((each) => each.id === draft.itemId);
          if (latest) setNewer(latest.updatedAt);
        },
      },
    );
  };
  const saveMine = () => {
    const latest = queryClient
      .getQueryData<VaultItems>(ITEMS_QUERY_KEY)
      ?.items.find((each) => each.id === draft.itemId);
    setNewer(undefined);
    submit(typed.current.content, typed.current.vaultId, latest);
  };
  const conflict = save.error !== null && isConflict(save.error);

  return (
    <div className="grid gap-4 px-2">
      {!draft.itemId && draft.content.type === 'login' && draft.content.urls.length > 0 && (
        <p className="text-small">{t.fromTab}</p>
      )}
      {conflict && (
        <Notice
          tone="warning"
          title={t.conflict}
          {...(newer !== undefined && { action: { label: t.saveMine, onAct: saveMine } })}
        >
          {newer !== undefined && t.conflictText(ago(newer))}
        </Notice>
      )}
      {save.error && !conflict && (
        <Notice tone="warning" title={t.failed}>
          {t.failedText}
        </Notice>
      )}
      <ItemForm
        id={FORM}
        initial={draft.content}
        vaults={vault.vaults}
        vaultId={draft.vaultId}
        showPassword={!draft.itemId}
        onChange={(content, vaultId) => {
          typed.current = { content, vaultId };
          void session.set('draft', { ...draft, content, vaultId });
        }}
        onSubmit={(content, vaultId) => submit(content, vaultId)}
        generator={{
          options: options ?? DEFAULT_GENERATOR_OPTIONS,
          onOptionsChange: setOptions,
          language,
          onUsed: remember,
        }}
      />
      <div className="flex justify-end gap-2">
        <Button onClick={() => void finish(draft.itemId)}>{t.cancel}</Button>
        <Button type="submit" form={FORM} variant="ink" busy={save.isPending}>
          {draft.itemId ? t.save : t.add}
        </Button>
      </div>
    </div>
  );
}
