import { ITEM_TYPES } from '@ismou-workspace/pass-contracts/vault';
import { ItemTypeIcon } from '@ismou-workspace/pass-ui';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  MainAction,
} from '@ismou-workspace/ui';
import { useLocation, useNavigate } from 'react-router';
import { PASS_WEB_PARAMS, PASS_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';

/** Pages where a new item is written beside their list: others send to every item. */
const LIST_PREFIXES = ['/types/', '/vaults/'];

/**
 * The app's main action, at the head of the sidebar: "New item", a login, a card, an identity or
 * a note, written beside the list shown (in its vault, when a vault is shown).
 */
export function NewItemAction() {
  const t = useMessages();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const listed =
    pathname === PASS_WEB_PATHS.items ||
    pathname === PASS_WEB_PATHS.favorites ||
    LIST_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  const base = listed ? pathname : PASS_WEB_PATHS.items;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <MainAction label={t.layout.newItem} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-52">
        {ITEM_TYPES.map((type) => (
          <DropdownMenuItem
            key={type}
            onSelect={() =>
              navigate(`${base}?${new URLSearchParams({ [PASS_WEB_PARAMS.create]: type })}`)
            }
          >
            <ItemTypeIcon type={type} />
            {t.layout.newItemOf[type]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
