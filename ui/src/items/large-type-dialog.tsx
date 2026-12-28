import { Button, Dialog } from '@ismou-workspace/ui';
import { usePassUiMessages } from '../translations';

/** Letters in ink, digits and symbols each in a colour of their own. */
function colourOf(character: string): string {
  if (/\p{L}/u.test(character)) return '';
  return /\p{N}/u.test(character) ? 'text-coral-ink' : 'text-tint-ink';
}

/** A password large, to be read and typed elsewhere. */
export function LargeTypeDialog({
  password,
  onCopy,
  onClose,
}: {
  password: string;
  onCopy: () => void;
  onClose: () => void;
}) {
  const t = usePassUiMessages();
  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={t.items.largeTitle}
      actions={
        <>
          <Button onClick={onCopy}>{t.items.copy}</Button>
          <Button variant="ink" onClick={onClose}>
            {t.items.close}
          </Button>
        </>
      }
    >
      <p data-tint="lilac" className="break-all text-center font-mono text-title">
        {[...password].map((character, index) => (
          <span key={index} className={colourOf(character)}>
            {character}
          </span>
        ))}
      </p>
      <p>{t.items.largeHint}</p>
    </Dialog>
  );
}
