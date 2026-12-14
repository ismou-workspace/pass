import { useSiteIcon } from '@ismou-workspace/pass-contracts/client';
import {
  formatTotpCode,
  type ItemContent,
  type ItemType,
  passwordStrength,
  type StrengthScore,
  siteIconHostOf,
  siteOf,
  totpCode,
} from '@ismou-workspace/pass-contracts/vault';
import {
  Caption,
  Code,
  IconButton,
  IconMark,
  Inline,
  LetterMark,
  Progress,
  ProgressRing,
  Stack,
  useCopy,
} from '@ismou-workspace/ui';
import {
  CheckIcon,
  CopyIcon,
  CreditCardIcon,
  EyeIcon,
  EyeSlashIcon,
  IdentificationCardIcon,
  KeyIcon,
  NoteIcon,
} from '@phosphor-icons/react';
import { type ReactNode, useEffect, useState } from 'react';
import { usePassUiMessages } from '../translations';

/** Each type's icon. */
export function ItemTypeIcon({ type }: { type: ItemType }) {
  switch (type) {
    case 'login':
      return <KeyIcon />;
    case 'card':
      return <CreditCardIcon />;
    case 'identity':
      return <IdentificationCardIcon />;
    case 'note':
      return <NoteIcon />;
  }
}

/** A login's site icon, on white, the size of a badge's icons (its type's icon when it has none). */
export function ItemFavicon({ content }: { content: ItemContent }) {
  const host = siteIconHostOf(content);
  const icon = useSiteIcon(host);
  return icon ? (
    <img src={icon} alt="" className="size-3 shrink-0 rounded-xs bg-white" />
  ) : (
    <ItemTypeIcon type={content.type} />
  );
}

/**
 * The picture of an item: a login, its site's icon (its first letter while it loads, or when it
 * has none); anything else, its type's icon in the primary colour.
 */
export function ItemMark({ content }: { content: ItemContent }) {
  const t = usePassUiMessages();
  const icon = useSiteIcon(siteIconHostOf(content));
  if (content.type === 'login') {
    const site = content.urls.map(siteOf).find(Boolean);
    const name = site?.name || content.title || t.items.untitled;
    return <LetterMark name={name} src={icon} />;
  }
  return (
    <IconMark shape="tile" tone="primary">
      <ItemTypeIcon type={content.type} />
    </IconMark>
  );
}

/** The title shown for an item. */
export function useItemTitle(): (content: ItemContent) => string {
  const t = usePassUiMessages();
  return (content) => content.title.trim() || t.items.untitled;
}

export interface CopyButtonProps {
  value: string;
  /** What is copied, for its name ("Copy: Password"). */
  label: string;
  /** After each copy (the generator keeps what was copied). */
  onCopied?: () => void;
}

/** Copies a value, a check saying so for a moment. */
export function CopyButton({ value, label, onCopied }: CopyButtonProps) {
  const t = usePassUiMessages();
  const { copied, copy } = useCopy();
  return (
    <IconButton
      variant="ghost"
      size="icon-xs"
      label={t.items.copyOf(label)}
      icon={copied ? <CheckIcon /> : <CopyIcon />}
      onClick={() => void copy(value).then(onCopied)}
    />
  );
}

/** Whether a secret shows, and the button showing or hiding it. */
export function useReveal(): { revealed: boolean; toggle: ReactNode } {
  const t = usePassUiMessages();
  const [revealed, setRevealed] = useState(false);
  return {
    revealed,
    toggle: (
      <IconButton
        variant="ghost"
        size="icon-xs"
        label={revealed ? t.items.hide : t.items.show}
        aria-pressed={revealed}
        icon={revealed ? <EyeSlashIcon /> : <EyeIcon />}
        onClick={() => setRevealed((shown) => !shown)}
      />
    ),
  };
}

/** A secret, hidden behind dots until shown: monospace, so look-alikes read apart. */
export function SecretText({ value, revealed }: { value: string; revealed: boolean }) {
  return <Code size="body">{revealed ? value : '•'.repeat(Math.min(12, value.length || 8))}</Code>;
}

/** The moment, every second: what second-factor codes count down with. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** A second-factor code as it is now, and the time it has left around it. */
export function TotpView({ secret }: { secret: string }) {
  const t = usePassUiMessages();
  const now = useNow();
  const code = totpCode(secret, now);
  if (!code) return <Caption>{t.items.invalidTotp}</Caption>;
  const seconds = Math.ceil(code.remainingMs / 1000);
  return (
    <Inline gap="sm">
      <ProgressRing
        size="md"
        value={(code.remainingMs / (code.period * 1000)) * 100}
        label={t.items.secondsLeft(seconds)}
        tone={seconds <= 5 ? 'danger' : 'primary'}
      >
        {seconds}
      </ProgressRing>
      <Code size="body">{formatTotpCode(code.code)}</Code>
    </Inline>
  );
}

/** The current code of a secret, for copying. */
export function currentTotp(secret: string): string {
  return totpCode(secret)?.code ?? '';
}

/** How strong a password is, `undefined` while it is measured. */
export function useStrength(
  password: string,
  userInputs: string[] = [],
): StrengthScore | undefined {
  const [score, setScore] = useState<StrengthScore>();
  const inputs = userInputs.join('\n');
  useEffect(() => {
    let current = true;
    setScore(undefined);
    void passwordStrength(password, inputs ? inputs.split('\n') : []).then((strength) => {
      if (current) setScore(strength.score);
    });
    return () => {
      current = false;
    };
  }, [password, inputs]);
  return score;
}

/** A password's strength: a bar and its word. */
export function StrengthMeter({
  password,
  userInputs,
}: {
  password: string;
  userInputs?: string[];
}) {
  const t = usePassUiMessages();
  const score = useStrength(password, userInputs);
  if (!password) return null;
  return (
    <Stack gap="xs" aria-live="polite">
      <Progress
        value={score === undefined ? null : ((score + 1) / 5) * 100}
        tone={score !== undefined && score < 2 ? 'danger' : score === 4 ? 'success' : 'primary'}
        aria-label={t.strength.label}
      />
      <Caption>{score === undefined ? ' ' : t.strength.score(score)}</Caption>
    </Stack>
  );
}
