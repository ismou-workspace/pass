import { Navigate, useParams } from 'react-router';
import { PASS_WEB_PARAMS, PASS_WEB_PATHS } from '../app.paths';
import { useVaultItems } from '../features/items/use-vault-items';

/** `/items/:itemId`: the item where it is, among all or in the trash. */
export function ItemPage() {
  const { itemId = '' } = useParams();
  const { items, pending } = useVaultItems();
  if (pending) return null;
  const trashed = items.find((item) => item.id === itemId)?.trashedAt;
  const base = trashed ? PASS_WEB_PATHS.trash : PASS_WEB_PATHS.items;
  return <Navigate to={`${base}?${PASS_WEB_PARAMS.item}=${encodeURIComponent(itemId)}`} replace />;
}
