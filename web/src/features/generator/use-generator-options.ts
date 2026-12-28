import {
  useChangeSettings,
  useRememberGenerated,
  useSettings,
} from '@ismou-workspace/pass-contracts/client';
import {
  DEFAULT_GENERATOR_OPTIONS,
  type GeneratorOptions,
  type PassphraseLanguage,
} from '@ismou-workspace/pass-contracts/vault';
import { useLocale } from '@ismou-workspace/translations/react';
import { useState } from 'react';
import { useDebouncedCallback } from 'use-debounce';

export function useWordLanguage(): PassphraseLanguage {
  return useLocale().startsWith('fr') ? 'fr' : 'en';
}

/** The account's generator: each change kept in its settings, a second after the last. */
export function useGeneratorOptions() {
  const settings = useSettings();
  const { mutate } = useChangeSettings();
  const remember = useRememberGenerated();
  const language = useWordLanguage();
  const [chosen, setChosen] = useState<GeneratorOptions>();
  const save = useDebouncedCallback((generator: GeneratorOptions) => {
    mutate((current) => ({ ...current, generator }));
  }, 1000);
  return {
    options: chosen ?? settings.data?.content.generator ?? DEFAULT_GENERATOR_OPTIONS,
    onOptionsChange(options: GeneratorOptions) {
      setChosen(options);
      save(options);
    },
    language,
    onUsed: (password: string) => remember(password),
  };
}
