import { ITEM_TYPES, type ItemType } from '@ismou-workspace/pass-contracts/vault';
import { useSearchParams } from 'react-router';
import { PASS_WEB_PARAMS } from '../../app.paths';

/** What the address says of a list: the open item, the type shown, the search. */
export function useItemLocation() {
  const [params, setParams] = useSearchParams();
  const type = params.get(PASS_WEB_PARAMS.type);

  function change(patch: Record<string, string | undefined>, replace = false) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(patch)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace },
    );
  }

  return {
    itemId: params.get(PASS_WEB_PARAMS.item) ?? undefined,
    type: (ITEM_TYPES as readonly string[]).includes(type ?? '') ? (type as ItemType) : undefined,
    search: params.get(PASS_WEB_PARAMS.search) ?? '',
    create: params.get(PASS_WEB_PARAMS.create) ?? undefined,
    change,
  };
}
