import type { PasswordHistoryEntry } from '@ismou-workspace/pass-contracts/vault';
import { Button, Dialog, SecretRow } from '@ismou-workspace/ui';
import { usePassUiMessages } from '../translations';
import { useAgo } from './item-parts';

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
  const ago = useAgo();
  return (
    <Dialog
      open
      onClose={onClose}
      title={t.items.previousTitle}
      actions={<Button onClick={onClose}>{t.items.close}</Button>}
    >
      <div>
        {history.map((entry) => (
          <SecretRow
            key={`${entry.changedAt}-${entry.password}`}
            label={t.items.replaced(ago(entry.changedAt))}
            value={entry.password}
            onCopy={onCopy}
          />
        ))}
      </div>
    </Dialog>
  );
}
