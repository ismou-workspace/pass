import { useRememberGenerated, useSaveItem } from '@ismou-workspace/pass-contracts/client';
import {
  type DecryptedItem,
  type DecryptedVault,
  emptyItemContent,
  type ItemContent,
  type ItemType,
} from '@ismou-workspace/pass-contracts/vault';
import { ItemDetails, ItemForm, useItemTitle, usePassUiMessages } from '@ismou-workspace/pass-ui';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  ColorDot,
  EntityActionGroup,
  ErrorAlert,
  IconButton,
  Inline,
  InlineNote,
  PanelHeader,
  Stack,
  Text,
} from '@ismou-workspace/ui';
import { TrashIcon, XIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useMessages } from '../../translations';
import { useGeneratorOptions } from '../generator/use-generator-options';
import { useItemActions } from './use-item-actions';
import { useItemLocation } from './use-item-location';

/** The detail panel's content: its own scrolling, the frame's gutter. */
function PanelBody({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto pb-(--frame-clearance)">
        <Stack gap="lg" className="mx-auto w-full max-w-2xl px-(--frame-gutter) pt-8 pb-12">
          {children}
        </Stack>
      </div>
    </div>
  );
}

function CloseButton() {
  const t = useMessages();
  const navigate = useNavigate();
  const location = useItemLocation();
  return (
    <IconButton
      variant="ghost"
      size="icon-sm"
      label={t.items.close}
      icon={<XIcon />}
      onClick={() =>
        navigate(location.hrefWith({ item: undefined, edit: undefined, create: undefined }))
      }
    />
  );
}

interface EditorProps {
  item?: DecryptedItem;
  type: ItemType;
  vaults: readonly DecryptedVault[];
  vaultId: string;
}

/** An item being written: a new one, or one changed. */
function ItemEditor({ item, type, vaults, vaultId }: EditorProps) {
  const t = useMessages();
  const ui = usePassUiMessages();
  const navigate = useNavigate();
  const location = useItemLocation();
  const save = useSaveItem();
  const remember = useRememberGenerated();
  const [generatorOptions, setGeneratorOptions] = useGeneratorOptions();
  const titleOf = useItemTitle();
  const title = item ? titleOf(item.content) : t.items.newTitle(ui.items.types[type]);

  return (
    <PanelBody>
      <PanelHeader title={title} actions={<CloseButton />} />
      <ItemForm
        key={item?.id ?? type}
        initial={item?.content ?? emptyItemContent(type)}
        vaults={vaults}
        vaultId={vaultId}
        generatorOptions={generatorOptions}
        onGeneratorOptionsChange={setGeneratorOptions}
        onGenerated={(password) => remember(password)}
        creating={!item}
        pending={save.isPending}
        error={save.error}
        onCancel={() =>
          navigate(
            location.hrefWith(
              item ? { edit: undefined } : { create: undefined, item: undefined, edit: undefined },
            ),
          )
        }
        onSubmit={(content: ItemContent, chosenVault: string) =>
          save.mutate(
            { item, vaultId: chosenVault, content },
            {
              onSuccess: (saved) =>
                navigate(location.hrefWith({ item: saved.id, edit: undefined, create: undefined })),
            },
          )
        }
      />
    </PanelBody>
  );
}

interface ViewerProps {
  item: DecryptedItem;
  vaults: readonly DecryptedVault[];
  vaultId: string | undefined;
}

/** An item open: what it holds, and what can be done to it. */
function ItemViewer({ item, vaults, vaultId }: ViewerProps) {
  const t = useMessages();
  const locale = useLocale();
  const title = useItemTitle()(item.content);
  const menu = useItemActions(item, vaults, vaultId);
  const remember = useRememberGenerated();
  const vault = vaults.find((candidate) => candidate.id === vaultId);

  return (
    <PanelBody>
      <PanelHeader
        title={title}
        actions={
          <Inline gap="xs">
            <EntityActionGroup label={t.items.actionsFor(title)} actions={menu.actions} />
            <CloseButton />
          </Inline>
        }
      />
      <Stack gap="lg">
        {item.trashedAt && (
          <InlineNote icon={<TrashIcon />}>
            {t.items.trashedOn(
              new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(
                new Date(item.trashedAt),
              ),
            )}
          </InlineNote>
        )}
        <ErrorAlert title={t.items.failed} error={menu.error} />
        <ItemDetails
          item={item}
          vault={
            vaults.length > 1 && vault ? (
              <Inline gap="sm">
                <ColorDot color={vault.content.color} />
                <Text>{vault.content.name}</Text>
              </Inline>
            ) : undefined
          }
          onPasswordCopied={(password) => remember(password)}
        />
      </Stack>
      {menu.dialogs}
    </PanelBody>
  );
}

export interface ItemPanelProps {
  items: readonly DecryptedItem[];
  vaults: readonly DecryptedVault[];
  vaultIdOf: (item: DecryptedItem) => string | undefined;
  /** Where a new item goes by default: the vault shown, or the first. */
  defaultVaultId: string | undefined;
}

/** Beside the list: the item open, being edited, or a new one being written. */
export function ItemPanel({ items, vaults, vaultIdOf, defaultVaultId }: ItemPanelProps) {
  const location = useItemLocation();
  if (location.creating && defaultVaultId) {
    return <ItemEditor type={location.creating} vaults={vaults} vaultId={defaultVaultId} />;
  }
  const item = items.find((candidate) => candidate.id === location.openItemId);
  if (!item) return null;
  const vaultId = vaultIdOf(item);
  if (location.editing && item.trashedAt === null && vaultId) {
    return <ItemEditor item={item} type={item.content.type} vaults={vaults} vaultId={vaultId} />;
  }
  return <ItemViewer item={item} vaults={vaults} vaultId={vaultId} />;
}
