import {
  type GeneratorOptions,
  GeneratorOptionsSchema,
  generate,
} from '@ismou-workspace/pass-contracts/vault';
import {
  Button,
  Code,
  FormField,
  FormGrid,
  IconButton,
  Inline,
  Input,
  SegmentedControl,
  Stack,
  SwitchField,
} from '@ismou-workspace/ui';
import { ArrowsClockwiseIcon } from '@phosphor-icons/react';
import { useEffect, useId, useState } from 'react';
import { CopyButton, StrengthMeter } from '../items/item-parts';
import { usePassUiMessages } from '../translations';

export interface GeneratorPanelProps {
  options: GeneratorOptions;
  onOptionsChange: (options: GeneratorOptions) => void;
  /** Puts the password where it is needed (a form's field, a page's). */
  onUse?: (password: string) => void;
  /** The password copied: it is used, the history keeps it. */
  onCopied?: (password: string) => void;
}

/** A number typed in a field, kept within what the options allow. */
function numberOf(value: string, fallback: number): number {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** Generates a password or a passphrase as the options say, again on demand. */
export function GeneratorPanel({ options, onOptionsChange, onUse, onCopied }: GeneratorPanelProps) {
  const t = usePassUiMessages();
  const g = t.generator;
  const id = useId();
  const [password, setPassword] = useState(() => generate(options));
  const [lengthText, setLengthText] = useState(String(options.length));
  const [wordsText, setWordsText] = useState(String(options.words));

  useEffect(() => setPassword(generate(options)), [options]);

  /** Applies a change the schema accepts (out-of-range numbers fall back to the current ones). */
  function change(patch: Partial<GeneratorOptions>) {
    const next = GeneratorOptionsSchema.parse({ ...options, ...patch });
    onOptionsChange(next);
  }

  return (
    <Stack gap="md">
      <Stack gap="sm">
        <Inline gap="sm" justify="between">
          <Code size="body" aria-live="polite">
            {password}
          </Code>
          <Inline gap="xs">
            <IconButton
              variant="ghost"
              size="icon-sm"
              label={g.regenerate}
              icon={<ArrowsClockwiseIcon />}
              onClick={() => setPassword(generate(options))}
            />
            <CopyButton value={password} label={g.password} onCopied={() => onCopied?.(password)} />
          </Inline>
        </Inline>
        <StrengthMeter password={password} />
      </Stack>
      <SegmentedControl<GeneratorOptions['kind']>
        label={g.kind}
        value={options.kind}
        onValueChange={(kind) => change({ kind })}
        options={[
          { value: 'password', label: g.password },
          { value: 'passphrase', label: g.passphrase },
        ]}
      />
      {options.kind === 'password' ? (
        <Stack gap="sm">
          <FormField label={g.length} htmlFor={`${id}-length`}>
            <Input
              id={`${id}-length`}
              type="number"
              size="sm"
              min={8}
              max={128}
              value={lengthText}
              onChange={(event) => {
                setLengthText(event.target.value);
                const length = numberOf(event.target.value, options.length);
                if (length >= 8 && length <= 128) change({ length });
              }}
              onBlur={() => setLengthText(String(options.length))}
            />
          </FormField>
          <FormGrid>
            <SwitchField
              id={`${id}-uppercase`}
              label={g.uppercase}
              checked={options.uppercase}
              onCheckedChange={(uppercase) => change({ uppercase })}
            />
            <SwitchField
              id={`${id}-lowercase`}
              label={g.lowercase}
              checked={options.lowercase}
              onCheckedChange={(lowercase) => change({ lowercase })}
            />
            <SwitchField
              id={`${id}-digits`}
              label={g.digits}
              checked={options.digits}
              onCheckedChange={(digits) => change({ digits })}
            />
            <SwitchField
              id={`${id}-symbols`}
              label={g.symbols}
              checked={options.symbols}
              onCheckedChange={(symbols) => change({ symbols })}
            />
          </FormGrid>
          <SwitchField
            id={`${id}-ambiguous`}
            label={g.avoidAmbiguous}
            description={g.avoidAmbiguousHint}
            checked={options.avoidAmbiguous}
            onCheckedChange={(avoidAmbiguous) => change({ avoidAmbiguous })}
          />
        </Stack>
      ) : (
        <Stack gap="sm">
          <FormGrid>
            <FormField label={g.words} htmlFor={`${id}-words`}>
              <Input
                id={`${id}-words`}
                type="number"
                size="sm"
                min={3}
                max={12}
                value={wordsText}
                onChange={(event) => {
                  setWordsText(event.target.value);
                  const words = numberOf(event.target.value, options.words);
                  if (words >= 3 && words <= 12) change({ words });
                }}
                onBlur={() => setWordsText(String(options.words))}
              />
            </FormField>
            <FormField label={g.separator} htmlFor={`${id}-separator`}>
              <Input
                id={`${id}-separator`}
                size="sm"
                maxLength={3}
                value={options.separator}
                onChange={(event) => change({ separator: event.target.value })}
              />
            </FormField>
          </FormGrid>
          <SwitchField
            id={`${id}-capitalize`}
            label={g.capitalize}
            checked={options.capitalize}
            onCheckedChange={(capitalize) => change({ capitalize })}
          />
          <SwitchField
            id={`${id}-number`}
            label={g.includeNumber}
            checked={options.includeNumber}
            onCheckedChange={(includeNumber) => change({ includeNumber })}
          />
        </Stack>
      )}
      {onUse && (
        <Inline justify="end">
          <Button onClick={() => onUse(password)}>{g.use}</Button>
        </Inline>
      )}
    </Stack>
  );
}
