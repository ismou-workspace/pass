import { useDeleteVault, useSaveVault } from '@ismou-workspace/pass-contracts/client';
import {
  type DecryptedVault,
  VAULT_COLORS,
  type VaultColor,
} from '@ismou-workspace/pass-contracts/vault';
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
  ErrorAlert,
  FormField,
  Input,
  SegmentedControl,
  Stack,
} from '@ismou-workspace/ui';
import { type FormEvent, useState } from 'react';
import { useMessages } from '../../translations';

interface VaultFormProps {
  vault?: DecryptedVault;
  onSaved: (vault: DecryptedVault) => void;
}

function VaultForm({ vault, onSaved }: VaultFormProps) {
  const t = useMessages();
  const v = t.vaults;
  const save = useSaveVault();
  const [name, setName] = useState(vault?.content.name ?? '');
  const [color, setColor] = useState<VaultColor>(vault?.content.color ?? 'blue');
  const [error, setError] = useState<string>();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError(v.nameRequired);
      return;
    }
    setError(undefined);
    save.mutate({ vault, content: { name: trimmed, color } }, { onSuccess: onSaved });
  }

  return (
    <Stack asChild gap="lg">
      <form noValidate onSubmit={handleSubmit}>
        <DialogHeader>
          <DialogTitle>{vault ? v.editTitle : v.createTitle}</DialogTitle>
          <DialogDescription>{vault ? v.editDescription : v.createDescription}</DialogDescription>
        </DialogHeader>
        <FormField label={v.name} htmlFor="vault-name" error={error}>
          <Input
            id="vault-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={100}
            autoComplete="off"
            autoFocus
          />
        </FormField>
        <FormField label={v.color} htmlFor="vault-color">
          <SegmentedControl<VaultColor>
            id="vault-color"
            label={v.color}
            value={color}
            onValueChange={setColor}
            options={VAULT_COLORS.map((option) => ({
              value: option,
              label: t.colors[option],
              icon: <ColorDot color={option} />,
            }))}
            iconOnly
          />
        </FormField>
        <ErrorAlert title={v.failed} error={save.error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t.common.cancel}</Button>
          </DialogClose>
          <Button type="submit" loading={save.isPending}>
            {vault ? t.common.save : v.create}
          </Button>
        </DialogFooter>
      </form>
    </Stack>
  );
}

export interface VaultDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The vault to rename; without one, the dialog creates a vault. */
  vault?: DecryptedVault;
  onSaved?: (vault: DecryptedVault) => void;
}

/** Creates a vault, or renames one and changes its colour. */
export function VaultDialog({ open, onOpenChange, vault, onSaved }: VaultDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <VaultForm
          vault={vault}
          onSaved={(saved) => {
            onOpenChange(false);
            onSaved?.(saved);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

export interface DeleteVaultDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vault: DecryptedVault;
  /** How many items (not in the trash) go to the trash with it. */
  itemCount: number;
  onDeleted?: () => void;
}

/** Deletes a vault: its items go to the trash. */
export function DeleteVaultDialog({
  open,
  onOpenChange,
  vault,
  itemCount,
  onDeleted,
}: DeleteVaultDialogProps) {
  const t = useMessages();
  const remove = useDeleteVault();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <Stack gap="lg">
          <DialogHeader>
            <DialogTitle>{t.vaults.deleteTitle}</DialogTitle>
            <DialogDescription>
              {t.vaults.deleteDescription(vault.content.name, itemCount)}
            </DialogDescription>
          </DialogHeader>
          <ErrorAlert title={t.vaults.deleteFailed} error={remove.error} />
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">{t.common.cancel}</Button>
            </DialogClose>
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={() =>
                remove.mutate(vault.id, {
                  onSuccess: () => {
                    onOpenChange(false);
                    onDeleted?.();
                  },
                })
              }
            >
              {t.vaults.delete}
            </Button>
          </DialogFooter>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
