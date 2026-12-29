import { useSaveVault } from '@ismou-workspace/pass-contracts/client';
import {
  type DecryptedVault,
  VAULT_COLORS,
  type VaultColor,
} from '@ismou-workspace/pass-contracts/vault';
import { Button, Dialog, Field, Notice, Swatches } from '@ismou-workspace/ui';
import { type FormEvent, useState } from 'react';
import { useMessages } from '../../translations';

/** Creates a vault, or names one again and changes its colour. */
export function VaultDialog({ vault, onClose }: { vault?: DecryptedVault; onClose: () => void }) {
  const t = useMessages();
  const save = useSaveVault();
  const [name, setName] = useState(vault?.content.name ?? '');
  const [color, setColor] = useState<VaultColor>(vault?.content.color ?? 'blue');
  const [missing, setMissing] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    setMissing(!trimmed);
    if (!trimmed) return;
    save.mutate(
      { vault, content: { ...vault?.content, name: trimmed, color } },
      { onSuccess: onClose },
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={vault ? t.vaults.edit : t.vaults.newVault}
      actions={
        <>
          <Button onClick={onClose}>{t.common.cancel}</Button>
          <Button type="submit" form="pass-vault" variant="ink" busy={save.isPending}>
            {vault ? t.common.save : t.vaults.create}
          </Button>
        </>
      }
    >
      <form id="pass-vault" noValidate onSubmit={submit} className="grid gap-4">
        <Field
          label={t.vaults.name}
          placeholder={t.vaults.example}
          {...(!vault && { help: t.vaults.text })}
          value={name}
          maxLength={100}
          autoComplete="off"
          autoFocus
          error={missing ? t.vaults.nameRequired : undefined}
          onChange={(event) => setName(event.target.value)}
        />
        <Swatches
          label={t.vaults.colour}
          value={color}
          onChange={(next) => setColor(VAULT_COLORS.find((one) => one === next) ?? 'lilac')}
        />
        {save.error && (
          <Notice tone="warning" title={t.form.failedTitle}>
            {save.error.message}
          </Notice>
        )}
      </form>
    </Dialog>
  );
}
