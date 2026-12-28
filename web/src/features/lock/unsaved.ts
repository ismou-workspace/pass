import { useEffect } from 'react';

const forms = new Set<symbol>();

/** A form holding typed text: the automatic lock waits for it, an hour at most. */
export function useUnsaved(dirty: boolean): void {
  useEffect(() => {
    if (!dirty) return;
    const form = Symbol('unsaved');
    forms.add(form);
    return () => {
      forms.delete(form);
    };
  }, [dirty]);
}

export const hasUnsaved = (): boolean => forms.size > 0;
