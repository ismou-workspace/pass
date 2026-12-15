import { useVaultSession } from '@ismou-workspace/pass-contracts/client';
import { type DecryptedVault, ITEM_TYPES } from '@ismou-workspace/pass-contracts/vault';
import { ItemTypeIcon, usePassUiMessages } from '@ismou-workspace/pass-ui';
import {
  Button,
  ColorDot,
  EntityMenu,
  EntityMenuButton,
  SidebarNav,
  SidebarNavItem,
  SidebarNavSection,
} from '@ismou-workspace/ui';
import {
  GearSixIcon,
  LockSimpleIcon,
  MagicWandIcon,
  PencilSimpleIcon,
  PlusIcon,
  ShieldCheckIcon,
  SquaresFourIcon,
  StarIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { PASS_WEB_PATHS, typePath, vaultPath } from '../../app.paths';
import { useMessages } from '../../translations';
import { useVaultItems } from '../items/use-vault-items';
import { DeleteVaultDialog, VaultDialog } from '../vaults/vault-dialogs';

function VaultItem({
  vault,
  count,
  deletable,
}: {
  vault: DecryptedVault;
  count: number;
  deletable: boolean;
}) {
  const t = useMessages();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const path = vaultPath(vault.id);
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  return (
    <>
      <EntityMenu
        label={t.vaults.actionsFor(vault.content.name)}
        actions={[
          {
            id: 'rename',
            label: t.vaults.rename,
            icon: <PencilSimpleIcon />,
            onSelect: () => setRenaming(true),
          },
          ...(deletable
            ? [
                {
                  id: 'delete',
                  label: t.vaults.delete,
                  icon: <TrashIcon />,
                  destructive: true,
                  onSelect: () => setDeleting(true),
                },
              ]
            : []),
        ]}
      >
        <SidebarNavItem
          asChild
          level={1}
          icon={<ColorDot color={vault.content.color} />}
          active={pathname === path}
          badge={count}
          action={<EntityMenuButton size="icon-xs" />}
        >
          <Link to={path}>
            <span className="truncate">{vault.content.name}</span>
          </Link>
        </SidebarNavItem>
      </EntityMenu>
      <VaultDialog open={renaming} onOpenChange={setRenaming} vault={vault} />
      <DeleteVaultDialog
        open={deleting}
        onOpenChange={setDeleting}
        vault={vault}
        itemCount={count}
        onDeleted={() => {
          if (pathname === path) navigate(PASS_WEB_PATHS.items);
        }}
      />
    </>
  );
}

/** The sidebar: every item, the favorites, by type, the vaults, then the tools. */
export function PassNavigation() {
  const t = useMessages();
  const ui = usePassUiMessages();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { lock } = useVaultSession();
  const { items, vaults, vaultIdOf } = useVaultItems();
  const [creating, setCreating] = useState(false);
  const live = items.filter((item) => item.trashedAt === null);
  const countOf = (vaultId: string) => live.filter((item) => vaultIdOf(item) === vaultId).length;

  return (
    <SidebarNav label={t.layout.navigation}>
      <SidebarNavSection>
        <SidebarNavItem
          asChild
          icon={<SquaresFourIcon />}
          active={pathname === PASS_WEB_PATHS.items}
          badge={live.length}
        >
          <Link to={PASS_WEB_PATHS.items}>{t.views.all}</Link>
        </SidebarNavItem>
        <SidebarNavItem
          asChild
          icon={<StarIcon />}
          activeIcon={<StarIcon weight="fill" />}
          active={pathname === PASS_WEB_PATHS.favorites}
        >
          <Link to={PASS_WEB_PATHS.favorites}>{t.views.favorites}</Link>
        </SidebarNavItem>
      </SidebarNavSection>
      <SidebarNavSection label={t.views.types}>
        {ITEM_TYPES.map((type) => (
          <SidebarNavItem
            key={type}
            asChild
            icon={<ItemTypeIcon type={type} />}
            active={pathname === typePath(type)}
          >
            <Link to={typePath(type)}>{ui.items.plural[type]}</Link>
          </SidebarNavItem>
        ))}
      </SidebarNavSection>
      <SidebarNavSection
        label={t.views.vaults}
        action={
          <Button
            variant="ghost"
            size="icon-xs"
            className="text-muted-foreground"
            aria-label={t.vaults.new}
            title={t.vaults.new}
            onClick={() => setCreating(true)}
          >
            <PlusIcon />
          </Button>
        }
      >
        {vaults.map((vault) => (
          <VaultItem
            key={vault.id}
            vault={vault}
            count={countOf(vault.id)}
            deletable={vaults.length > 1}
          />
        ))}
      </SidebarNavSection>
      <SidebarNavSection>
        <SidebarNavItem
          asChild
          icon={<ShieldCheckIcon />}
          active={pathname === PASS_WEB_PATHS.health}
        >
          <Link to={PASS_WEB_PATHS.health}>{t.views.health}</Link>
        </SidebarNavItem>
        <SidebarNavItem
          asChild
          icon={<MagicWandIcon />}
          active={pathname === PASS_WEB_PATHS.generator}
        >
          <Link to={PASS_WEB_PATHS.generator}>{t.views.generator}</Link>
        </SidebarNavItem>
        <SidebarNavItem asChild icon={<TrashIcon />} active={pathname === PASS_WEB_PATHS.trash}>
          <Link to={PASS_WEB_PATHS.trash}>{t.views.trash}</Link>
        </SidebarNavItem>
        <SidebarNavItem
          icon={<LockSimpleIcon />}
          onClick={() => void lock()}
          title={t.layout.lockShortcut}
        >
          {t.layout.lock}
        </SidebarNavItem>
      </SidebarNavSection>
      <VaultDialog
        open={creating}
        onOpenChange={setCreating}
        onSaved={(vault) => navigate(vaultPath(vault.id))}
      />
    </SidebarNav>
  );
}

/** The settings, pinned at the bottom of the sidebar, above the account. */
export function PassSettingsNavigation() {
  const t = useMessages();
  const { pathname } = useLocation();
  return (
    <SidebarNav label={t.layout.navigation}>
      <SidebarNavItem asChild icon={<GearSixIcon />} active={pathname === PASS_WEB_PATHS.settings}>
        <Link to={PASS_WEB_PATHS.settings}>{t.views.settings}</Link>
      </SidebarNavItem>
    </SidebarNav>
  );
}
