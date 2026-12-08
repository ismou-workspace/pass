import type { DecryptedItem } from '@ismou-workspace/pass-contracts/vault';
import { ItemMark, useItemTitle } from '@ismou-workspace/pass-ui';
import {
  Button,
  Caption,
  ErrorAlert,
  Identity,
  PageHeader,
  Panel,
  RowList,
  RowListItem,
  RowMeta,
  RowTarget,
  SettingsSection,
  Stack,
  Text,
} from '@ismou-workspace/ui';
import { useMutation } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { itemHref } from '../app.paths';
import {
  breachedLogins,
  loginsWithPasswords,
  reusedGroups,
  weakLogins,
} from '../features/health/password-health';
import { useVaultItems } from '../features/items/use-vault-items';
import { useMessages } from '../translations';

/** Items to look at, each opening where it can be changed. */
function ItemLines({ items }: { items: { item: DecryptedItem; meta?: ReactNode }[] }) {
  const titleOf = useItemTitle();
  return (
    <RowList>
      {items.map(({ item, meta: line }) => (
        <RowListItem key={item.id}>
          <RowTarget asChild>
            <Link to={itemHref(item.id)}>
              <Identity media={<ItemMark content={item.content} />} title={titleOf(item.content)} />
              {line && <RowMeta>{line}</RowMeta>}
            </Link>
          </RowTarget>
        </RowListItem>
      ))}
    </RowList>
  );
}

/** Passwords to change first: weak, reused, breached. */
export function HealthPage() {
  const t = useMessages();
  const h = t.health;
  const { items, pending } = useVaultItems();
  const [weak, setWeak] = useState<DecryptedItem[]>();
  const breached = useMutation({
    mutationFn: (logins: readonly DecryptedItem[]) => breachedLogins(logins),
  });
  const logins = loginsWithPasswords(items);
  const reused = reusedGroups(items);

  useEffect(() => {
    let current = true;
    setWeak(undefined);
    void weakLogins(items).then((found) => {
      if (current) setWeak(found);
    });
    return () => {
      current = false;
    };
  }, [items]);

  return (
    <Panel className="flex-1">
      <div className="h-full min-h-0 overflow-y-auto pb-(--frame-clearance)">
        <Stack gap="xl" className="max-w-3xl px-(--frame-gutter) pt-8 pb-12">
          <PageHeader title={t.views.health} description={h.description} />
          <SettingsSection
            title={`${h.weak} (${weak?.length ?? '…'})`}
            description={h.weakDescription}
          >
            {pending || !weak ? (
              <Caption>{h.measuring}</Caption>
            ) : weak.length === 0 ? (
              <Text muted>{h.noneWeak}</Text>
            ) : (
              <ItemLines items={weak.map((item) => ({ item }))} />
            )}
          </SettingsSection>
          <SettingsSection
            title={`${h.reused} (${reused.reduce((total, group) => total + group.length, 0)})`}
            description={h.reusedDescription}
          >
            {reused.length === 0 ? (
              <Text muted>{h.noneReused}</Text>
            ) : (
              <ItemLines
                items={reused.flatMap((group) =>
                  group.map((item) => ({ item, meta: h.reusedTimes(group.length) })),
                )}
              />
            )}
          </SettingsSection>
          <SettingsSection
            title={breached.data ? `${h.breached} (${breached.data.length})` : h.breached}
            description={h.breachedDescription}
          >
            <Stack gap="md">
              <div>
                <Button
                  variant="outline"
                  loading={breached.isPending}
                  disabled={logins.length === 0}
                  onClick={() => breached.mutate(items)}
                >
                  {breached.isPending ? h.checking : h.check}
                </Button>
              </div>
              <ErrorAlert title={h.checkFailed} error={breached.error} />
              {breached.data === undefined ? (
                <Text muted>{h.notChecked}</Text>
              ) : breached.data.length === 0 ? (
                <Text muted>{h.noneBreached}</Text>
              ) : (
                <ItemLines
                  items={breached.data.map(({ item, count }) => ({
                    item,
                    meta: h.seenTimes(count),
                  }))}
                />
              )}
            </Stack>
          </SettingsSection>
        </Stack>
      </div>
    </Panel>
  );
}
