import { alertOf, type DecryptedItem, type Health } from '@ismou-workspace/pass-contracts/vault';
import { useAgo, usePassUiMessages } from '@ismou-workspace/pass-ui';
import { useLocale } from '@ismou-workspace/translations/react';
import { Notice } from '@ismou-workspace/ui';
import { TrashIcon } from '@phosphor-icons/react';
import { useMessages } from '../../translations';
import { daysLeft } from './item-row';

/** The one notice above an item's rows: in the trash, or what is wrong with its password. */
export function ItemAlert({
  item,
  health,
  onRestore,
  onChangePassword,
}: {
  item: DecryptedItem;
  health: Health | undefined;
  onRestore: () => void;
  onChangePassword: () => void;
}) {
  const t = useMessages();
  const ui = usePassUiMessages();
  const ago = useAgo();
  const locale = useLocale();

  if (item.trashedAt) {
    return (
      <Notice
        tone="warning"
        icon={TrashIcon}
        action={{ label: t.actions.restore, onAct: onRestore }}
      >
        {t.alert.trashed(ago(item.trashedAt), daysLeft(item.trashedAt))}
      </Notice>
    );
  }
  const alert = health && alertOf(item, health);
  if (!health || !alert) return null;
  const change = { label: t.actions.changePassword, onAct: onChangePassword };

  if (alert === 'breached') {
    const count = health.breached.find((entry) => entry.item.id === item.id)?.count ?? 0;
    return (
      <Notice tone="danger" title={t.alert.breached} action={change}>
        {t.alert.breachedText(count.toLocaleString(locale))}
      </Notice>
    );
  }
  if (alert === 'reused') {
    const titles = health.reused
      .find((group) => group.some((other) => other.id === item.id))
      ?.filter((other) => other.id !== item.id)
      .map((other) => `“${other.content.title || ui.items.untitled}”`)
      .join(', ');
    return (
      <Notice tone="warning" title={t.alert.reused(titles ?? '')} action={change}>
        {t.alert.reusedText}
      </Notice>
    );
  }
  const score = health.weak.find((entry) => entry.item.id === item.id)?.score ?? 0;
  return (
    <Notice tone="warning" title={t.alert.weak} action={change}>
      {t.alert.weakText(ui.strength.score(score))}
    </Notice>
  );
}
