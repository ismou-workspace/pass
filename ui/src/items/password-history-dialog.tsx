import type { PasswordHistoryEntry } from '@ismou-workspace/pass-contracts/vault';
import { useFormatLocale, useSharedMessages } from '@ismou-workspace/translations/react';
import { Button, CopySecretButton, Dialog, IconButton, List, Row } from '@ismou-workspace/ui';
import { ClockCounterClockwiseIcon, EyeIcon, EyeSlashIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { usePassUiMessages } from '../translations';
import { useAgo } from './item-parts';

/** The date a password was replaced: today or yesterday in words, else the day and the month. */
function useReplacedWhen(): (iso: string) => string {
  const t = usePassUiMessages();
  const ago = useAgo();
  const locale = useFormatLocale();
  return (iso) => {
    const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
    if (days < 2) return t.items.replaced(ago(iso));
    const when = new Date(iso);
    const year = when.getFullYear() === new Date().getFullYear() ? undefined : 'numeric';
    return t.items.replacedOn(
      new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year }).format(when),
    );
  };
}

/** One former password: hidden until asked for, with its date under the dots. */
function HistoryRow({
  entry,
  onCopy,
}: {
  entry: PasswordHistoryEntry;
  onCopy: (password: string) => unknown;
}) {
  const t = usePassUiMessages();
  const words = useSharedMessages().ui.secretRow;
  const replacedWhen = useReplacedWhen();
  const [shown, setShown] = useState(false);
  const label = t.items.fields.password;
  return (
    <Row
      media={{ icon: ClockCounterClockwiseIcon }}
      title={shown ? entry.password : '••••••••••••'}
      detail={replacedWhen(entry.changedAt)}
      actions={
        <>
          <IconButton
            icon={shown ? EyeSlashIcon : EyeIcon}
            label={shown ? words.hide(label) : words.show(label)}
            onClick={() => setShown(!shown)}
          />
          <CopySecretButton value={entry.password} label={words.copy(label)} onCopy={onCopy} />
        </>
      }
    />
  );
}

/** A login's former passwords, hidden until asked for. */
export function PasswordHistoryDialog({
  history,
  onCopy,
  onClose,
}: {
  history: readonly PasswordHistoryEntry[];
  onCopy: (password: string) => unknown;
  onClose: () => void;
}) {
  const t = usePassUiMessages();
  return (
    <Dialog
      open
      onClose={onClose}
      title={t.items.previousTitle}
      actions={<Button onClick={onClose}>{t.items.close}</Button>}
    >
      <List>
        {history.map((entry) => (
          <HistoryRow key={`${entry.changedAt}-${entry.password}`} entry={entry} onCopy={onCopy} />
        ))}
      </List>
    </Dialog>
  );
}
