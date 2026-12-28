import { useChangeSettings } from '@ismou-workspace/pass-contracts/client';
import type { GeneratorOptions } from '@ismou-workspace/pass-contracts/vault';
import { GeneratedPassword, GeneratorSettings, useGenerator } from '@ismou-workspace/pass-ui';
import { Button } from '@ismou-workspace/ui';
import { useEffect, useRef, useState } from 'react';
import { useMessages } from '../../translations';
import { useLanguage } from './use-popup-vault';

/** A change is kept this long after the last one. */
const KEEP_AFTER_MS = 1000;

/** The generator's choices: shown at once, kept in the settings a second later. */
export function useGeneratorOptions(
  saved: GeneratorOptions,
): [GeneratorOptions, (options: GeneratorOptions) => void] {
  const change = useChangeSettings();
  const [chosen, setChosen] = useState<GeneratorOptions>();
  const pending = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flush = useRef<() => void>(undefined);
  const keep = (generator: GeneratorOptions) => {
    setChosen(generator);
    clearTimeout(pending.current);
    flush.current = () => {
      flush.current = undefined;
      change.mutate((current) => ({ ...current, generator }));
    };
    pending.current = setTimeout(() => flush.current?.(), KEEP_AFTER_MS);
  };
  // Leaving the screen keeps what waits.
  useEffect(
    () => () => {
      clearTimeout(pending.current);
      flush.current?.();
    },
    [],
  );
  return [chosen ?? saved, keep];
}

export function GeneratorView({
  saved,
  onCopy,
}: {
  saved: GeneratorOptions;
  onCopy: (password: string) => void;
}) {
  const t = useMessages().generator;
  const language = useLanguage();
  const [options, setOptions] = useGeneratorOptions(saved);
  const { password, regenerate } = useGenerator(options, language);
  return (
    <div className="grid gap-4 px-2">
      <GeneratedPassword password={password}>
        <Button variant="ink" onClick={() => onCopy(password)}>
          {t.copy}
        </Button>
        <Button onClick={regenerate}>{t.another}</Button>
      </GeneratedPassword>
      <GeneratorSettings options={options} onChange={setOptions} language={language} />
    </div>
  );
}
