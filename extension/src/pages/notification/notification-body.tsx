import { emptyItemContent } from '@ismou-workspace/pass-contracts/vault';
import { useItemMedia } from '@ismou-workspace/pass-ui';
import { List, Row, Select } from '@ismou-workspace/ui';
import type { ReactNode } from 'react';
import type { VaultChoice } from '../../shared/protocol';
import { useMessages } from '../../translations';

/** What a notification says: a title, what it is about, its buttons. */
export function Ask({
  title,
  children,
  actions,
}: {
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div role="dialog" aria-label={title} className="grid gap-3">
      <b className="text-balance font-medium text-subtitle">{title}</b>
      {children}
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** An item's row: its picture is the one it has everywhere (from its title). */
export function TitleRow({
  title,
  detail,
  onOpen,
}: {
  title: string;
  detail?: string;
  onOpen?: () => void;
}) {
  const media = useItemMedia({ ...emptyItemContent('login'), title });
  return (
    <Row
      media={media}
      title={title}
      {...(detail !== undefined && { detail })}
      {...(onOpen && { onOpen })}
    />
  );
}

/** The login it is about. */
export function LoginRow({ title, detail }: { title: string; detail: string }) {
  return (
    <List>
      <TitleRow title={title} detail={detail} />
    </List>
  );
}

/** Where a new login goes, when there is a choice. */
export function VaultField({
  vaults,
  value,
  onChange,
}: {
  vaults: VaultChoice[];
  value: string | undefined;
  onChange: (id: string) => void;
}) {
  const t = useMessages().notification;
  if (vaults.length < 2) return null;
  return (
    <Select
      label={t.vault}
      value={value ?? vaults[0]?.id}
      options={vaults.map((vault) => ({ value: vault.id, label: vault.name }))}
      onChange={onChange}
    />
  );
}
