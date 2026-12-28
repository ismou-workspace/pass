/** Pages of the Pass web client. */
export const PASS_WEB_PATHS = {
  /** Every item. */
  items: '/',
  vaults: '/vaults',
  /** The items of one vault. */
  vault: '/vaults/:vaultId',
  health: '/health',
  generator: '/generator',
  trash: '/trash',
  /** One item, opened where it is. */
  item: '/items/:itemId',
  settings: '/settings',
  settingsPage: '/settings/:page',
  /** Pass's settings as the core's Settings frames them. */
  settingsFrame: '/settings/frame',
  settingsFramePage: '/settings/frame/:page',
  /** Locks this browser's pages of Pass. */
  lock: '/lock',
} as const;

/** Query parameters of the item pages, so a refresh restores the screen. */
export const PASS_WEB_PARAMS = {
  item: 'item',
  type: 'type',
  search: 'q',
  /** A new item of this type is being written (`?new=login`). */
  create: 'new',
} as const;

export const vaultPath = (vaultId: string) => PASS_WEB_PATHS.vault.replace(':vaultId', vaultId);
export const itemPath = (itemId: string) => PASS_WEB_PATHS.item.replace(':itemId', itemId);
