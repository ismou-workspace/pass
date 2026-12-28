import { CodeField, List, Row } from '@ismou-workspace/ui';
import { LockSimpleOpenIcon } from '@phosphor-icons/react';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { ask } from '../../shared/messaging';
import { useMessages } from '../../translations';
import { openUnlock, tellFrame } from '../extension-app';

/**
 * Locked. With this browser's PIN: six boxes, unlocking on the last digit; the background tries
 * it and keeps the vault key (the frame never holds it). Without one (or after too many wrong
 * ones): a way to the extension's own window, the only place the master password is typed.
 */
export function MenuUnlock({
  token,
  pin,
  onUnlocked,
}: {
  token: string;
  pin: boolean;
  onUnlocked: () => void;
}) {
  const t = useMessages().menu;
  const boxes = useRef<HTMLDivElement>(null);
  const [code, setCode] = useState('');
  const unlock = useMutation({
    mutationFn: (value: string) => ask('menu-unlock', { token, pin: value }),
    onSuccess: ({ result }) => {
      if (result === 'unlocked') onUnlocked();
      else setCode('');
    },
    onError: () => setCode(''),
  });
  const forgotten = unlock.data?.result === 'forgotten';

  // A frame in a page can't take the focus itself: the page gives it, then the first box takes it.
  useEffect(() => {
    if (!pin) return;
    const focusBoxes = () => boxes.current?.querySelector('input')?.focus();
    if (document.hasFocus()) focusBoxes();
    window.addEventListener('focus', focusBoxes, { once: true });
    tellFrame('menu', token, { type: 'focus' });
    return () => window.removeEventListener('focus', focusBoxes);
  }, [pin, token]);

  const error = unlock.error
    ? t.pinFailed
    : unlock.data?.result === 'wrong' && !code
      ? t.wrongPin(unlock.data.attemptsLeft)
      : undefined;

  return (
    <div className="grid gap-1">
      <div className="grid gap-2 px-3 pt-3 pb-2">
        <b className="font-medium">{t.locked}</b>
        {forgotten && <p className="text-small">{t.pinForgotten}</p>}
        {!pin && <p className="text-small">{t.noMaster}</p>}
      </div>
      {pin && !forgotten ? (
        <div ref={boxes} className="px-1 pb-2">
          <CodeField
            label={t.pin}
            masked
            autoFocus
            value={code}
            onChange={setCode}
            onComplete={(value) => unlock.mutate(value)}
            disabled={unlock.isPending}
            error={error}
          />
        </div>
      ) : (
        <List>
          <Row
            media={{ icon: LockSimpleOpenIcon }}
            title={t.unlock}
            detail={t.opens}
            onOpen={() => void openUnlock()}
          />
        </List>
      )}
    </div>
  );
}
