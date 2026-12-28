import type { DecryptedVault } from '@ismou-workspace/pass-contracts/vault';
import { Select } from '@ismou-workspace/ui';
import { VaultIcon } from '@phosphor-icons/react';
import { usePassUiMessages } from '../translations';

/** Which vault something goes into. */
export function VaultSelect({
  vaults,
  value,
  onChange,
  label,
}: {
  vaults: readonly DecryptedVault[];
  value: string;
  onChange: (vaultId: string) => void;
  label?: string;
}) {
  const t = usePassUiMessages();
  return (
    <Select
      label={label ?? t.items.fields.vault}
      value={value}
      onChange={onChange}
      options={vaults.map((vault) => ({
        value: vault.id,
        label: vault.content.name,
        media: { icon: VaultIcon, tint: vault.content.color },
      }))}
    />
  );
}
