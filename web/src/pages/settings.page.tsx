import { AppAccount } from '@ismou-workspace/app-react';
import { AppPage, PageHead } from '@ismou-workspace/ui';
import { useNavigate } from 'react-router';
import { PASS_WEB_PATHS } from '../app.paths';
import { SettingsView } from '../features/settings/settings-view';
import { useSettingsLocation } from '../features/settings/use-settings-location';
import { PassBar } from '../features/shell/pass-bar';
import { useMessages } from '../translations';

/** The settings on a page of Pass, for one who asks here rather than in Settings. */
export function SettingsRoute() {
  const t = useMessages();
  const navigate = useNavigate();
  const { page, open } = useSettingsLocation();
  const titles = {
    extension: t.extension.title,
    phone: t.phone.title,
    'never-saved': t.never.title,
  };
  return (
    <AppPage
      tint="lilac"
      head={
        <PageHead
          title={page ? titles[page] : t.settings.title}
          onBack={() => (page ? open(null) : navigate(PASS_WEB_PATHS.items))}
          account={<AppAccount />}
        />
      }
      bar={<PassBar add={undefined} />}
    >
      <SettingsView framed={false} page={page} open={open} />
    </AppPage>
  );
}
