import { useUndoable } from '@ismou-workspace/app-react';
import { useEmptyTrash } from '@ismou-workspace/pass-contracts/client';
import { TrashHead } from '@ismou-workspace/ui';
import { ItemsView } from '../features/items/items-view';
import { useMessages } from '../translations';

export function TrashPage() {
  const t = useMessages();
  const { done } = useUndoable();
  const empty = useEmptyTrash();
  return (
    <ItemsView
      view={{ kind: 'trash' }}
      place="all"
      head={
        <TrashHead
          busy={empty.isPending}
          onEmpty={() =>
            empty.mutate(undefined, {
              onSuccess: () => done({ message: t.toasts.trashEmptied }),
              onError: () => done({ message: t.toasts.failed }),
            })
          }
        />
      }
    />
  );
}
