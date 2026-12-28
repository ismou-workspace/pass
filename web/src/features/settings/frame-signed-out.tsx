import { Button, Empty } from '@ismou-workspace/ui';
import { PASS_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';

export function FrameSignedOut() {
  const t = useMessages();
  return (
    <Empty
      title={t.settings.signIn}
      action={
        <Button
          variant="ink"
          onClick={() => window.open(PASS_WEB_PATHS.items, '_blank', 'noopener')}
        >
          {t.settings.openPass}
        </Button>
      }
    />
  );
}
