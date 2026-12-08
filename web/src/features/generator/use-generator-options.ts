import { useChangeSettings, useSettings } from '@ismou-workspace/pass-contracts/client';
import {
  DEFAULT_GENERATOR_OPTIONS,
  type GeneratorOptions,
} from '@ismou-workspace/pass-contracts/vault';
import { useState } from 'react';
import { useDebouncedCallback } from 'use-debounce';

/** Changes settle before they are saved: typing a length writes once. */
const SAVE_DELAY_MS = 800;

/** The generator's options, the last ones chosen on any device, saved as they change. */
export function useGeneratorOptions(): [GeneratorOptions, (options: GeneratorOptions) => void] {
  const settings = useSettings();
  const change = useChangeSettings();
  const [local, setLocal] = useState<GeneratorOptions>();
  const save = useDebouncedCallback(
    (generator: GeneratorOptions) => change.mutate((current) => ({ ...current, generator })),
    SAVE_DELAY_MS,
  );
  const options = local ?? settings.data?.content.generator ?? DEFAULT_GENERATOR_OPTIONS;
  return [
    options,
    (next) => {
      setLocal(next);
      save(next);
    },
  ];
}
