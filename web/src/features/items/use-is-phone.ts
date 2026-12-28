import { useSyncExternalStore } from 'react';

/** The design system's phone: one column. */
const PHONE = '(max-width: 699px)';

export function useIsPhone(): boolean {
  return useSyncExternalStore(
    (change) => {
      const query = window.matchMedia?.(PHONE);
      query?.addEventListener('change', change);
      return () => query?.removeEventListener('change', change);
    },
    () => window.matchMedia?.(PHONE).matches ?? false,
  );
}
