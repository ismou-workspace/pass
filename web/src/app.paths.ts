import type { ItemType } from '@ismou-workspace/pass-contracts/vault';

/** Pages of the Pass web client. */
export const PASS_WEB_PATHS = {
  /** Every item. */
  items: '/',
  favorites: '/favorites',
  /** The items of one type (`/types/login`). */
  type: '/types/:type',
  /** The items of one vault. */
  vault: '/vaults/:vaultId',
  trash: '/trash',
  /** Weak, reused and breached passwords. */
  health: '/health',
  generator: '/generator',
  settings: '/settings',
} as const;

/** Query parameters of the item pages, kept so a refresh restores the screen. */
export const PASS_WEB_PARAMS = {
  /** The item open beside the list. */
  item: 'item',
  /** `1`: the open item is being edited. */
  edit: 'edit',
  /** A new item of this type (`?new=login`) is being written. */
  create: 'new',
  /** The search typed over the list. */
  search: 'q',
} as const;

export const typePath = (type: ItemType) => PASS_WEB_PATHS.type.replace(':type', type);
export const vaultPath = (vaultId: string) => PASS_WEB_PATHS.vault.replace(':vaultId', vaultId);

/** Where an item opens: beside every item. */
export function itemHref(itemId: string, base: string = PASS_WEB_PATHS.items): string {
  return `${base}?${new URLSearchParams({ [PASS_WEB_PARAMS.item]: itemId })}`;
}
