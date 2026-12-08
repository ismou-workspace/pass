import { cn, Panel } from '@ismou-workspace/ui';
import { ItemListPanel } from '../features/items/item-list-panel';
import { ItemPanel } from '../features/items/item-panel';
import { useItemLocation } from '../features/items/use-item-location';
import { useVaultItems } from '../features/items/use-vault-items';

/**
 * Every page listing items (all, favorites, a type, a vault, the trash): the list, and once an
 * item is open or written, a second panel on the right. Small screens show one at a time.
 */
export function ItemsPage() {
  const location = useItemLocation();
  const vault = useVaultItems(location.view, location.search);
  const open = vault.items.some((item) => item.id === location.openItemId);
  const split = location.creating !== undefined || open;
  const { view } = location;
  const shownVault =
    view.kind === 'vault'
      ? vault.vaults.find((candidate) => candidate.id === view.vaultId)?.id
      : undefined;
  const defaultVaultId = shownVault ?? vault.vaults[0]?.id;

  return (
    <>
      <Panel className={cn('flex-1', split && 'hidden md:block')}>
        <ItemListPanel
          shown={vault.shown}
          vaults={vault.vaults}
          vaultIdOf={vault.vaultIdOf}
          pending={vault.pending}
          error={vault.error}
          unreadable={vault.unreadable}
        />
      </Panel>
      {split && (
        <Panel appear className="flex-1">
          <ItemPanel
            items={vault.items}
            vaults={vault.vaults}
            vaultIdOf={vault.vaultIdOf}
            defaultVaultId={defaultVaultId}
          />
        </Panel>
      )}
    </>
  );
}
