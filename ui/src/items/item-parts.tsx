import { useSiteIcon } from '@ismou-workspace/pass-contracts/client';
import {
  type ItemContent,
  type ItemType,
  passwordStrength,
  type StrengthScore,
  siteIconHostOf,
  siteOf,
} from '@ismou-workspace/pass-contracts/vault';
import { useLocale } from '@ismou-workspace/translations/react';
import { Media, type MediaProps, Strength, type StrengthLevel } from '@ismou-workspace/ui';
import { CreditCardIcon, IdentificationCardIcon, KeyIcon, NoteIcon } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { usePassUiMessages } from '../translations';

export const ITEM_TYPE_ICONS = {
  login: KeyIcon,
  card: CreditCardIcon,
  identity: IdentificationCardIcon,
  note: NoteIcon,
} satisfies Record<ItemType, unknown>;

/** The title shown for an item. */
export function useItemTitle(): (content: ItemContent) => string {
  const t = usePassUiMessages();
  return (content) => content.title.trim() || t.items.untitled;
}

/** The pastels an item's picture takes: one per item, from its title, so it stays the same. */
const ITEM_TINTS = ['mint', 'blue', 'peach', 'coral'] as const;

function tintOf(title: string) {
  let hash = 0;
  for (const char of title) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return ITEM_TINTS[hash % ITEM_TINTS.length];
}

/**
 * The picture of an item: a login, its site's icon, else its first letter; anything else, its
 * type's icon. `icons` is what the settings say, for a page that holds no vault key.
 */
export function useItemMedia(content: ItemContent, icons?: boolean): MediaProps {
  const titleOf = useItemTitle();
  const icon = useSiteIcon(siteIconHostOf(content), icons);
  const tint = tintOf(titleOf(content));
  if (content.type !== 'login') return { icon: ITEM_TYPE_ICONS[content.type], tint };
  if (icon) return { image: icon };
  const name = content.urls.map(siteOf).find(Boolean)?.name ?? titleOf(content);
  return { person: { name, thing: tint } };
}

/** An item's picture, title and type, heading what it holds. */
export function ItemHeading({
  content,
  children,
}: {
  content: ItemContent;
  /** The buttons at the end. */
  children?: React.ReactNode;
}) {
  const t = usePassUiMessages();
  const titleOf = useItemTitle();
  const media = useItemMedia(content);
  return (
    <div className="flex items-center gap-3">
      <Media {...media} size={44} className="size-14!" />
      <div className="min-w-0 flex-1">
        <h2 className="wrap-anywhere text-title">{titleOf(content)}</h2>
        <small className="block text-grey text-small">{t.items.types[content.type]}</small>
      </div>
      {children && <div className="flex shrink-0 items-center">{children}</div>}
    </div>
  );
}

/** The time, followed every `interval` milliseconds. */
export function useNow(interval = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(timer);
  }, [interval]);
  return now;
}

const UNITS = [
  ['year', 365],
  ['month', 30],
  ['day', 1],
] as const;

/** How long ago a moment was, in words: today, yesterday, 12 days ago, 3 months ago. */
export function useAgo(): (iso: string) => string {
  const locale = useLocale();
  return (iso) => {
    const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
    const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    const [unit, size] = UNITS.find(([, length]) => days >= length) ?? ['day', 1];
    return format.format(-Math.max(0, Math.floor(days / size)), unit);
  };
}

/** A password's score, computed on the device; `undefined` while there is none. */
export function useStrength(
  password: string,
  inputs: readonly string[] = [],
): StrengthScore | undefined {
  const [score, setScore] = useState<StrengthScore>();
  const key = inputs.join('\n');
  useEffect(() => {
    if (!password) return setScore(undefined);
    let current = true;
    void passwordStrength(password, key.split('\n')).then((found) => {
      if (current) setScore(found.score);
    });
    return () => {
      current = false;
    };
  }, [password, key]);
  return score;
}

export function PasswordStrength({
  password,
  inputs,
  always = false,
}: {
  password: string;
  inputs?: readonly string[];
  /** Shown before anything is typed too: empty, reading "Strength". */
  always?: boolean;
}) {
  const t = usePassUiMessages();
  const score = useStrength(password, inputs);
  if (score === undefined) {
    return always ? <Strength /> : null;
  }
  return <Strength level={score as StrengthLevel} word={t.strength.score(score)} />;
}
