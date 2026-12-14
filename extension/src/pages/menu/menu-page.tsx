import { useSiteIcon } from '@ismou-workspace/pass-contracts/client';
import { emptyItemContent } from '@ismou-workspace/pass-contracts/vault';
import { ItemMark } from '@ismou-workspace/pass-ui';
import {
  AppIcon,
  Button,
  Caption,
  Code,
  CodeInput,
  IconMark,
  Identity,
  Inline,
  LetterMark,
  RowList,
  RowListItem,
  RowTarget,
  Stack,
  Text,
  TextLink,
} from '@ismou-workspace/ui';
import { EnvelopeSimpleIcon, FingerprintIcon, MagicWandIcon } from '@phosphor-icons/react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ask } from '../../shared/messaging';
import type { MenuPick, Suggestion } from '../../shared/protocol';
import { useMessages } from '../../translations';
import { openUnlock, tellParent, useKeepBackgroundAwake } from '../extension-app';

/** The frame's whole height, told to the page as it changes. */
function useReportHeight() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      tellParent({ type: 'resize', height: element.getBoundingClientRect().height }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return ref;
}

function SuggestionMark({ suggestion, siteIcons }: { suggestion: Suggestion; siteIcons: boolean }) {
  const icon = useSiteIcon(suggestion.iconHost, siteIcons);
  if (suggestion.type === 'login')
    return <LetterMark name={suggestion.markName || suggestion.title} src={icon} />;
  return <ItemMark content={emptyItemContent(suggestion.type)} />;
}

function Row({
  media,
  title,
  description,
  onPick,
}: {
  media: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  onPick: () => void;
}) {
  return (
    <RowListItem>
      <RowTarget onClick={onPick}>
        <Identity media={media} title={title} description={description} />
      </RowTarget>
    </RowListItem>
  );
}

/**
 * Locked, with this browser's PIN: six small boxes, nothing else, unlocking on the last digit; the
 * suggestions follow. The background tries the PIN and keeps the vault key (the frame never holds
 * it). A wrong PIN: new boxes, ringed red. Without a PIN (or after too many wrong ones): a button
 * to the popup, for the master password. Opened by its icon, the boxes take the keyboard.
 */
function MenuUnlock({
  token,
  pin,
  onUnlocked,
}: {
  token: string;
  pin: boolean;
  onUnlocked: () => void;
}) {
  const m = useMessages().menu;
  const boxes = useRef<HTMLDivElement>(null);
  const [code, setCode] = useState('');
  // A wrong PIN empties the boxes (new ones), ringed until the next digit.
  const [attempt, setAttempt] = useState(0);
  const [wrong, setWrong] = useState(false);
  const [forgotten, setForgotten] = useState(false);
  const unlock = useMutation({
    mutationFn: (value: string) => ask('menu-unlock', { token, pin: value }),
    onSuccess: ({ result }) => {
      if (result === 'unlocked') return onUnlocked();
      if (result === 'forgotten') setForgotten(true);
      retry();
    },
    onError: () => retry(),
  });

  function retry() {
    setCode('');
    setWrong(true);
    setAttempt((count) => count + 1);
  }

  // A frame in a page can't take the focus itself: the page gives it, then the first box takes it.
  useEffect(() => {
    if (!pin) return;
    const focusBoxes = () => boxes.current?.querySelector('input')?.focus();
    if (document.hasFocus()) focusBoxes();
    window.addEventListener('focus', focusBoxes, { once: true });
    tellParent({ type: 'focus' });
    return () => window.removeEventListener('focus', focusBoxes);
  }, [pin]);

  if (!pin || forgotten) {
    return (
      <Stack gap="sm">
        {forgotten && <Text muted>{m.pinForgotten}</Text>}
        <div>
          <Button size="sm" onClick={() => void openUnlock()}>
            {m.unlock}
          </Button>
        </div>
      </Stack>
    );
  }
  return (
    <div ref={boxes}>
      <CodeInput
        key={attempt}
        size="sm"
        masked
        autoFocus
        aria-label={m.pin}
        aria-invalid={wrong ? true : undefined}
        value={code}
        onChange={(value) => {
          setWrong(false);
          setCode(value);
        }}
        onComplete={(value) => unlock.mutate(value)}
        disabled={unlock.isPending}
        className="justify-center"
      />
    </div>
  );
}

/** The suggestions under a page's field: what Pass can fill there, picked with one click. */
export function MenuPage({ token }: { token: string }) {
  const t = useMessages();
  const m = t.menu;
  const ref = useReportHeight();
  useKeepBackgroundAwake();
  const menu = useQuery({
    queryKey: ['menu', token],
    queryFn: () => ask('menu-state', { token }),
  });

  // The keyboard in the frame: Escape closes it as it does on the page.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') tellParent({ type: 'close' });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  async function pick(choice: MenuPick) {
    const answer = await ask('menu-pick', { token, pick: choice }).catch(() => ({
      copy: undefined,
    }));
    if (answer.copy) await navigator.clipboard.writeText(answer.copy).catch(() => {});
    tellParent({ type: 'close' });
  }

  const data = menu.data;
  let body: ReactNode = null;
  if (data?.status === 'expired') body = <Caption>{m.expired}</Caption>;
  else if (data?.status === 'signed-out') body = <Text muted>{m.signedOut}</Text>;
  else if (data?.status === 'no-vault') {
    body = (
      <Stack gap="sm">
        <Text muted>{m.noVault}</Text>
        <TextLink external href={data.passUrl}>
          {m.setUp}
        </TextLink>
      </Stack>
    );
  } else if (data?.status === 'locked') {
    body = <MenuUnlock token={token} pin={data.pin} onUnlocked={() => void menu.refetch()} />;
  } else if (data?.status === 'ready') {
    const rows: ReactNode[] = [];
    if (data.generated) {
      rows.push(
        <Row
          key="generated"
          media={
            <IconMark>
              <MagicWandIcon />
            </IconMark>
          }
          title={m.useGenerated}
          description={<Code size="body">{data.generated}</Code>}
          onPick={() => void pick({ kind: 'generated' })}
        />,
      );
    }
    if (data.signUpEmail && (data.field === 'email' || data.field === 'username')) {
      rows.push(
        <Row
          key="email"
          media={
            <IconMark>
              <EnvelopeSimpleIcon />
            </IconMark>
          }
          title={m.useEmail(data.signUpEmail)}
          onPick={() => void pick({ kind: 'email' })}
        />,
      );
    }
    for (const passkey of data.passkeys) {
      rows.push(
        <Row
          key={`passkey-${passkey.credentialId}`}
          media={
            <IconMark>
              <FingerprintIcon />
            </IconMark>
          }
          title={m.passkey(passkey.userName)}
          description={passkey.title}
          onPick={() =>
            void pick({
              kind: 'passkey',
              itemId: passkey.itemId,
              credentialId: passkey.credentialId,
            })
          }
        />,
      );
    }
    for (const suggestion of data.suggestions) {
      rows.push(
        <Row
          key={suggestion.itemId}
          media={<SuggestionMark suggestion={suggestion} siteIcons={data.siteIcons} />}
          title={suggestion.title}
          description={suggestion.code ? m.code(suggestion.code) : suggestion.subtitle}
          onPick={() => void pick({ kind: 'item', itemId: suggestion.itemId })}
        />,
      );
    }
    const empty =
      data.form === 'otp'
        ? m.noCode
        : data.form === 'card'
          ? m.noCard
          : data.form === 'identity'
            ? m.noIdentity
            : undefined;
    body =
      rows.length > 0 ? (
        <RowList>{rows}</RowList>
      ) : empty ? (
        <Text muted>{empty}</Text>
      ) : (
        <Stack gap="sm">
          <Text strong>{m.noItem}</Text>
          <Text muted>{m.noItemDescription(data.host)}</Text>
          <div>
            <Button asChild variant="outline" size="sm">
              <a href={`${data.passUrl}/?new=login`} target="_blank" rel="noreferrer">
                {m.newLogin}
              </a>
            </Button>
          </div>
        </Stack>
      );
  }

  return (
    <div ref={ref}>
      <Stack gap="sm" className="p-3">
        {data?.status !== 'locked' && (
          <Inline gap="sm">
            <AppIcon brand="pass" size="sm" />
            <Caption>
              {data?.status === 'ready'
                ? data.form === 'sign-up'
                  ? `${m.signUp} · ${data.host}`
                  : data.host
                : t.app.name}
            </Caption>
          </Inline>
        )}
        {body}
      </Stack>
    </div>
  );
}
