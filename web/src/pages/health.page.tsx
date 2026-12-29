import { useUndoable } from '@ismou-workspace/app-react';
import { useChangeSettings, useSettings } from '@ismou-workspace/pass-contracts/client';
import {
  breachedLogins,
  type DecryptedItem,
  passwordFingerprint,
  webDigest,
} from '@ismou-workspace/pass-contracts/vault';
import { useAgo } from '@ismou-workspace/pass-ui';
import { useLocale } from '@ismou-workspace/translations/react';
import { Empty, GroupTitle, List, Notice, Skeleton, Split, Summary } from '@ismou-workspace/ui';
import { useMutation } from '@tanstack/react-query';
import { useHealth } from '../features/health/use-health';
import { ItemReader } from '../features/items/item-reader';
import { ItemRow } from '../features/items/item-row';
import { useIsPhone } from '../features/items/use-is-phone';
import { useItemLocation } from '../features/items/use-item-location';
import { useItemMenu } from '../features/items/use-item-menu';
import { useVaultItems } from '../features/items/use-vault-items';
import { PassPage } from '../features/shell/pass-page';
import { useMessages } from '../translations';

/** Checks every password against known breaches, and keeps the result in the settings. */
function useBreachCheck(items: readonly DecryptedItem[]) {
  const t = useMessages();
  const { done } = useUndoable();
  const change = useChangeSettings();
  return useMutation({
    mutationFn: async () => {
      const found = await breachedLogins(items, webDigest);
      const breached = await Promise.all(
        found.slice(0, 1_000).map(async ({ item, count }) => ({
          itemId: item.id,
          count,
          fingerprint: await passwordFingerprint(
            item.content.type === 'login' ? item.content.password : '',
            item.id,
            webDigest,
          ),
        })),
      );
      await change.mutateAsync((settings) => ({
        ...settings,
        health: { checkedAt: new Date().toISOString(), breached },
      }));
      return breached.length;
    },
    onSuccess: (count) => done({ message: count > 0 ? t.health.found(count) : t.health.noneFound }),
  });
}

export function HealthPage() {
  const t = useMessages();
  const locale = useLocale();
  const ago = useAgo();
  const data = useVaultItems();
  const settings = useSettings();
  const location = useItemLocation();
  const menu = useItemMenu(data.vaults);
  const health = useHealth(data.items);
  const check = useBreachCheck(data.items);
  const phone = useIsPhone();
  const checkedAt = settings.data?.content.health?.checkedAt;

  const groups = health
    ? [
        {
          id: 'breached',
          title: t.health.breached,
          rows: health.breached.map(({ item, count }) => ({
            item,
            detail: t.health.seen(count.toLocaleString(locale)),
          })),
        },
        ...health.reused.map((group, index) => ({
          id: `reused-${index}`,
          title: t.health.reused(group.length),
          rows: group.map((item) => ({ item, detail: undefined })),
        })),
        {
          id: 'weak',
          title: t.health.weak,
          rows: health.weak.map(({ item }) => ({ item, detail: undefined })),
        },
      ].filter((group) => group.rows.length > 0)
    : [];
  const first = groups[0]?.rows[0]?.item;
  const open = location.itemId
    ? data.items.find((item) => item.id === location.itemId)
    : phone
      ? undefined
      : first;

  const passwords = data.items.some(
    (item) => !item.trashedAt && item.content.type === 'login' && item.content.password,
  );

  function content() {
    if (data.pending || (passwords && !health)) {
      return <Skeleton className="mx-auto h-40 w-full max-w-160 rounded-box" />;
    }
    if (!passwords || !health) {
      return <Empty title={t.health.emptyTitle}>{t.health.emptyText}</Empty>;
    }
    const list = (
      <div className="grid grid-cols-1 gap-3">
        {groups.length === 0 && (
          <Empty title={t.health.good}>
            {checkedAt ? t.health.goodText : t.health.goodUnchecked}
          </Empty>
        )}
        {groups.map((group) => (
          <section key={group.id}>
            <GroupTitle>{group.title}</GroupTitle>
            <List>
              {group.rows.map(({ item, detail }) => (
                <ItemRow
                  key={item.id}
                  item={item}
                  detail={detail}
                  current={item.id === open?.id}
                  menu={menu.menuOf(item)}
                  copy={menu.copy}
                  onOpen={() => location.change({ item: item.id })}
                />
              ))}
            </List>
          </section>
        ))}
      </div>
    );
    // The score is the page's head: a full-width card, above the list and the reading pane.
    return (
      <div className="grid grid-cols-1 gap-3">
        <Summary
          value={Math.round((health.strong / health.total) * 100)}
          title={t.health.title(health.strong, health.total)}
          detail={`${checkedAt ? t.health.checked(ago(checkedAt)) : t.health.never} ${t.health.text}`}
          action={{
            label: check.isPending ? t.health.checking : t.health.check,
            onAct: () => {
              if (!check.isPending) check.mutate();
            },
          }}
        />
        {check.isError && (
          <Notice
            tone="warning"
            title={t.health.failedTitle}
            action={{ label: t.common.retry, onAct: () => check.mutate() }}
          >
            {t.health.failedText}
          </Notice>
        )}
        <Split
          list={list}
          onBack={() => location.change({ item: undefined })}
          reading={
            open && (
              <ItemReader
                item={open}
                vaults={data.vaults}
                vaultName={
                  data.vaults.find((vault) => vault.id === data.vaultIdOf(open))?.content.name
                }
                health={health}
                menu={menu}
              />
            )
          }
        />
      </div>
    );
  }

  return (
    <PassPage place="health">
      {content()}
      {menu.dialog}
    </PassPage>
  );
}
