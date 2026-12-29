import {
  type GeneratorOptions,
  GeneratorOptionsSchema,
  generate,
  type PassphraseLanguage,
  passphraseWordCount,
} from '@ismou-workspace/pass-contracts/vault';
import {
  Field,
  Segments,
  Select,
  SettingGroup,
  SettingRow,
  Slider,
  Surface,
  Switch,
} from '@ismou-workspace/ui';
import { type ReactNode, useCallback, useState } from 'react';
import { PasswordStrength } from '../items/item-parts';
import { usePassUiMessages } from '../translations';

/** A password as the options say: another on every change, and on demand. */
export function useGenerator(options: GeneratorOptions, language: PassphraseLanguage) {
  const key = `${JSON.stringify(options)}${language}`;
  const [made, setMade] = useState(() => ({ key, password: generate(options, language) }));
  // While rendering, so that the old password never shows under the new options.
  if (made.key !== key) setMade({ key, password: generate(options, language) });
  const regenerate = useCallback(
    () => setMade({ key, password: generate(options, language) }),
    [key, options, language],
  );
  return { password: made.password, regenerate };
}

/** The password, large, with its strength; what is done with it below. */
export function GeneratedPassword({
  password,
  children,
}: {
  password: string;
  children?: ReactNode;
}) {
  return (
    <Surface className="grid grid-cols-1 gap-3">
      <p aria-live="polite" className="wrap-anywhere text-title">
        {password}
      </p>
      <PasswordStrength password={password} />
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </Surface>
  );
}

const SETS = ['uppercase', 'lowercase', 'digits', 'symbols'] as const;

export function GeneratorSettings({
  options,
  onChange,
  language,
}: {
  options: GeneratorOptions;
  onChange: (options: GeneratorOptions) => void;
  /** The account's, for words whose language isn't chosen. */
  language: PassphraseLanguage;
}) {
  const t = usePassUiMessages().generator;
  const words = options.kind === 'passphrase';
  const change = (patch: Partial<GeneratorOptions>) =>
    onChange(GeneratorOptionsSchema.parse({ ...options, ...patch }));
  // A short French phrase has one more word than asked: the number shown is the real one.
  const count = words ? passphraseWordCount(options, language) : options.length;
  const lengthLabel = words ? t.wordCount(count) : t.characterCount(count);
  // Each setting is a row: its name left, its control right; the switches are rows of their own.
  return (
    <SettingGroup>
      <SettingRow
        title={t.type}
        end={
          <Segments<GeneratorOptions['kind']>
            label={t.type}
            value={options.kind}
            onChange={(kind) => change({ kind })}
            options={[
              { value: 'passphrase', label: t.words },
              { value: 'password', label: t.characters },
            ]}
          />
        }
      />
      <SettingRow
        title={lengthLabel}
        end={
          <Slider
            label={t.length}
            min={words ? 3 : 8}
            max={words ? 12 : 128}
            value={words ? options.words : options.length}
            onChange={(value) => change(words ? { words: value } : { length: value })}
          />
        }
      />
      {words ? (
        <>
          <SettingRow
            title={t.language}
            end={
              <Select
                shape="pill"
                label={t.language}
                value={options.wordList ?? language}
                options={[
                  { value: 'en', label: t.english },
                  { value: 'fr', label: t.french },
                ]}
                onChange={(wordList) => change({ wordList })}
              />
            }
          />
          <Field
            label={t.separator}
            maxLength={3}
            value={options.separator}
            autoComplete="off"
            onChange={(event) => change({ separator: event.target.value })}
          />
          <Switch
            label={t.capitalize}
            checked={options.capitalize}
            onCheckedChange={(capitalize) => change({ capitalize })}
          />
          <Switch
            label={t.number}
            checked={options.includeNumber}
            onCheckedChange={(includeNumber) => change({ includeNumber })}
          />
        </>
      ) : (
        <>
          {SETS.map((set) => (
            <Switch
              key={set}
              label={t[set]}
              checked={options[set]}
              // The last set switched on can't be switched off.
              disabled={options[set] && SETS.filter((other) => options[other]).length === 1}
              onCheckedChange={(on) => change({ [set]: on })}
            />
          ))}
          <Switch
            label={t.similar}
            hint={t.similarHint}
            checked={options.avoidAmbiguous}
            onCheckedChange={(avoidAmbiguous) => change({ avoidAmbiguous })}
          />
        </>
      )}
    </SettingGroup>
  );
}
