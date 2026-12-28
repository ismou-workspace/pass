import { useAppSession, useUndoable } from '@ismou-workspace/app-react';
import { useSecretClipboard } from '@ismou-workspace/pass-ui';
import { useLocale } from '@ismou-workspace/translations/react';
import { Button, RescueKey } from '@ismou-workspace/ui';
import { CopyIcon, DownloadSimpleIcon, PrinterIcon } from '@phosphor-icons/react';
import { useEffect } from 'react';
import { useMessages } from '../../translations';
import { downloadText } from '../transfer/download';

/** Prints the key alone, from a page of its own that holds nothing else. */
function print(text: string): void {
  const printed = window.open('', '_blank', 'width=600,height=600');
  if (!printed) return;
  const pre = printed.document.createElement('pre');
  pre.textContent = text;
  printed.document.body.append(pre);
  printed.print();
  printed.close();
}

/** The recovery key, shown once: copied, downloaded or printed, then ticked as saved. */
export function RecoveryKeyView({
  recoveryKey,
  action,
  onDone,
}: {
  recoveryKey: string;
  /** The button that goes on. */
  action: string;
  onDone: () => void;
}) {
  const t = useMessages();
  const k = t.recoveryKey;
  const locale = useLocale();
  const { account } = useAppSession();
  const { done } = useUndoable();
  const copy = useSecretClipboard(() => done({ message: t.toasts.clipboardCleared }));
  const text = () =>
    k.file(
      recoveryKey,
      account.email,
      new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(new Date()),
    );

  // It shows once: leaving now asks.
  useEffect(() => {
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, []);

  return (
    <RescueKey
      value={recoveryKey}
      onContinue={onDone}
      words={{ label: k.title, saved: k.saved, next: action }}
    >
      <div className="flex flex-wrap justify-center gap-2 phone:flex-col">
        <Button
          size="small"
          icon={CopyIcon}
          onClick={() => void copy(recoveryKey).then(() => done({ message: k.copied }))}
        >
          {k.copy}
        </Button>
        <Button
          size="small"
          icon={DownloadSimpleIcon}
          onClick={() => downloadText(k.fileName, text(), 'text/plain')}
        >
          {k.download}
        </Button>
        <Button size="small" icon={PrinterIcon} onClick={() => print(text())}>
          {k.print}
        </Button>
      </div>
    </RescueKey>
  );
}
