import { useCallback } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { PASS_WEB_PATHS } from '../../app.paths';

/** The pages of its own the settings open. */
export const SETTINGS_PAGES = ['extension', 'phone', 'never-saved'] as const;
export type SettingsPageId = (typeof SETTINGS_PAGES)[number];

export const settingsPageId = (value: string | null | undefined): SettingsPageId | null =>
  SETTINGS_PAGES.find((page) => page === value) ?? null;

/** Which page of the settings the address shows, framed or not, and the way to another. */
export function useSettingsLocation() {
  const { page } = useParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const base = pathname.startsWith(PASS_WEB_PATHS.settingsFrame)
    ? PASS_WEB_PATHS.settingsFrame
    : PASS_WEB_PATHS.settings;
  const open = useCallback(
    (next: SettingsPageId | null, options?: { replace?: boolean }) => {
      const to = next ? `${base}/${next}` : base;
      if (to !== window.location.pathname) navigate(to, options);
    },
    [base, navigate],
  );
  return { page: settingsPageId(page), open };
}
