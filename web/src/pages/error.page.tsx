import { Button, Empty } from '@ismou-workspace/ui';
import { useNavigate } from 'react-router';
import { PASS_WEB_PATHS } from '../app.paths';
import { PassPage } from '../features/shell/pass-page';
import { useMessages } from '../translations';

export function NotFoundPage() {
  const t = useMessages();
  const navigate = useNavigate();
  return (
    <PassPage place="all">
      <Empty
        title={t.frame.notFound}
        action={
          <Button variant="white" onClick={() => navigate(PASS_WEB_PATHS.items)}>
            {t.frame.home}
          </Button>
        }
      />
    </PassPage>
  );
}

/** A rendering that failed: outside the shell, so without its bar or dialogs. */
export function ErrorPage() {
  const t = useMessages();
  return (
    <Empty
      title={t.lock.couldNotOpen}
      action={
        <Button variant="ink" onClick={() => window.location.reload()}>
          {t.common.retry}
        </Button>
      }
    />
  );
}
