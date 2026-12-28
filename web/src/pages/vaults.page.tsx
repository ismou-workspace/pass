import { VAULTS_MAX } from '@ismou-workspace/pass-contracts';
import type { DecryptedVault } from '@ismou-workspace/pass-contracts/vault';
import { IconButton, List, Menu, type MenuItem, Row } from '@ismou-workspace/ui';
import {
  DotsThreeIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
  VaultIcon,
} from '@phosphor-icons/react';
import { useNavigate, useParams } from 'react-router';
import { PASS_WEB_PATHS, vaultPath } from '../app.paths';
import { ItemsView } from '../features/items/items-view';
import { useVaultItems } from '../features/items/use-vault-items';
import { usePassDialogs } from '../features/shell/pass-dialogs';
import { PassPage } from '../features/shell/pass-page';
import { useVaultDeletion } from '../features/vaults/use-delete-vault';
import { useMessages } from '../translations';

/** What a vault's three dots and right click offer. */
function useVaultMenu(count: number, onDeleted?: () => void) {
  const t = useMessages();
  const dialogs = usePassDialogs();
  const remove = useVaultDeletion();
  return (vault: DecryptedVault): MenuItem[] => [
    {
      id: 'edit',
      label: t.vaults.edit,
      icon: PencilSimpleIcon,
      onSelect: () => dialogs.editVault(vault),
    },
    {
      id: 'remove',
      label: t.vaults.remove,
      icon: TrashIcon,
      danger: true,
      ...(count < 2 && { disabled: t.vaults.needOne }),
      onSelect: () => remove(vault, onDeleted),
    },
  ];
}

export function VaultsPage() {
  const t = useMessages();
  const navigate = useNavigate();
  const dialogs = usePassDialogs();
  const { items, vaults, vaultIdOf } = useVaultItems();
  const menuOf = useVaultMenu(vaults.length);
  const full = vaults.length >= VAULTS_MAX;
  return (
    <PassPage place="vaults">
      <List className="mx-auto max-w-160">
        {vaults.map((vault) => (
          <Row
            key={vault.id}
            id={vault.id}
            media={{ icon: VaultIcon, tint: vault.content.color }}
            title={vault.content.name}
            detail={t.vaults.items(
              items.filter((item) => !item.trashedAt && vaultIdOf(item) === vault.id).length,
            )}
            menu={menuOf(vault)}
            chevron
            onOpen={() => navigate(vaultPath(vault.id))}
          />
        ))}
        <Row
          media={{ icon: PlusIcon }}
          title={t.vaults.newVault}
          {...(full ? { detail: t.vaults.tooMany } : { onOpen: () => dialogs.editVault() })}
        />
      </List>
    </PassPage>
  );
}

export function VaultPage() {
  const t = useMessages();
  const navigate = useNavigate();
  const { vaultId = '' } = useParams();
  const { vaults, pending } = useVaultItems();
  const vault = vaults.find((one) => one.id === vaultId);
  const back = () => navigate(PASS_WEB_PATHS.vaults);
  const menuOf = useVaultMenu(vaults.length, back);
  if (!pending && !vault) {
    return (
      <PassPage place="vaults">
        <p role="status">{t.vaults.gone}</p>
        <IconButton icon={VaultIcon} label={t.places.vaults} onClick={back} />
      </PassPage>
    );
  }
  return (
    <ItemsView
      view={{ kind: 'vault', vaultId }}
      place="vaults"
      head={
        vault && (
          <div className="flex items-center gap-2">
            <button type="button" onClick={back} className="text-grey">
              {t.places.vaults}
            </button>
            <h1 className="min-w-0 flex-1 truncate text-title">{vault.content.name}</h1>
            <Menu
              align="end"
              items={menuOf(vault)}
              trigger={<IconButton icon={DotsThreeIcon} weight="bold" label={t.actions.more} />}
            />
          </div>
        )
      }
    />
  );
}
