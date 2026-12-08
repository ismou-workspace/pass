import { ITEM_TYPES, type ItemType } from '@ismou-workspace/pass-contracts/vault';
import { useLocation, useParams, useSearchParams } from 'react-router';
import { PASS_WEB_PARAMS, PASS_WEB_PATHS } from '../../app.paths';

/** Which items a page lists. */
export type ItemView =
  | { kind: 'all' }
  | { kind: 'favorites' }
  | { kind: 'trash' }
  | { kind: 'type'; type: ItemType }
  | { kind: 'vault'; vaultId: string };

export interface ItemLocation {
  view: ItemView;
  /** The page's path: links keep it, changing the query only. */
  path: string;
  openItemId: string | undefined;
  editing: boolean;
  /** A new item of this type is being written. */
  creating: ItemType | undefined;
  search: string;
  /** The page's address with its query changed (`undefined` removes a parameter). */
  hrefWith: (changes: Partial<Record<keyof typeof PASS_WEB_PARAMS, string | undefined>>) => string;
}

function isItemType(value: string | undefined): value is ItemType {
  return (ITEM_TYPES as readonly string[]).includes(value ?? '');
}

/** Where the items pages stand: the list shown, the item open, what is being written. */
export function useItemLocation(): ItemLocation {
  const { pathname } = useLocation();
  const params = useParams();
  const [searchParams] = useSearchParams();
  const view: ItemView =
    pathname === PASS_WEB_PATHS.favorites
      ? { kind: 'favorites' }
      : pathname === PASS_WEB_PATHS.trash
        ? { kind: 'trash' }
        : isItemType(params.type)
          ? { kind: 'type', type: params.type }
          : params.vaultId
            ? { kind: 'vault', vaultId: params.vaultId }
            : { kind: 'all' };
  const created = searchParams.get(PASS_WEB_PARAMS.create) ?? undefined;

  return {
    view,
    path: pathname,
    openItemId: searchParams.get(PASS_WEB_PARAMS.item) ?? undefined,
    editing: searchParams.get(PASS_WEB_PARAMS.edit) === '1',
    creating: isItemType(created) ? created : undefined,
    search: searchParams.get(PASS_WEB_PARAMS.search) ?? '',
    hrefWith: (changes) => {
      const next = new URLSearchParams(searchParams);
      for (const [name, value] of Object.entries(changes)) {
        const param = PASS_WEB_PARAMS[name as keyof typeof PASS_WEB_PARAMS];
        if (value === undefined || value === '') next.delete(param);
        else next.set(param, value);
      }
      const query = next.toString();
      return query ? `${pathname}?${query}` : pathname;
    },
  };
}
