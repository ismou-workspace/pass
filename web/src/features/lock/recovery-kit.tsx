import { useAppSession } from '@ismou-workspace/app-react';
import { useLocale } from '@ismou-workspace/translations/react';
import { Button, CheckboxField, CopyableCodeBlock, Inline, Stack, Text } from '@ismou-workspace/ui';
import { DownloadSimpleIcon, PrinterIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useMessages } from '../../translations';
import { downloadText } from '../transfer/download';

export interface RecoveryKitProps {
  recoveryKey: string;
  /** The person saved it: what comes next. */
  onDone: () => void;
  doneLabel?: string;
}

/** The recovery key, shown once: copied, downloaded or printed before going on. */
export function RecoveryKit({ recoveryKey, onDone, doneLabel }: RecoveryKitProps) {
  const t = useMessages();
  const locale = useLocale();
  const { account } = useAppSession();
  const [saved, setSaved] = useState(false);
  const text = () =>
    t.recoveryKit.fileText(
      recoveryKey,
      account.email,
      new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(new Date()),
    );

  function print() {
    const printed = window.open('', '_blank', 'noopener=no,width=600,height=600');
    if (!printed) return;
    const pre = printed.document.createElement('pre');
    pre.textContent = text();
    printed.document.body.append(pre);
    printed.print();
    printed.close();
  }

  return (
    <Stack gap="lg">
      <Text muted>{t.recoveryKit.description}</Text>
      <CopyableCodeBlock value={recoveryKey} />
      <Inline gap="sm" wrap>
        <Button
          variant="outline"
          onClick={() => downloadText(t.recoveryKit.fileName, text(), 'text/plain')}
        >
          <DownloadSimpleIcon />
          {t.recoveryKit.download}
        </Button>
        <Button variant="outline" onClick={print}>
          <PrinterIcon />
          {t.recoveryKit.print}
        </Button>
      </Inline>
      <CheckboxField
        id="recovery-saved"
        label={t.recoveryKit.saved}
        checked={saved}
        onCheckedChange={(checked) => setSaved(checked === true)}
      />
      <Button size="lg" disabled={!saved} onClick={onDone}>
        {doneLabel ?? t.recoveryKit.continue}
      </Button>
    </Stack>
  );
}
