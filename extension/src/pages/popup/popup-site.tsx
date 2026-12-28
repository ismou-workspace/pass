import {
  type DecryptedItem,
  itemSubtitle,
  loginsForSite,
  siteOf,
} from '@ismou-workspace/pass-contracts/vault';
import { Button, Empty, GroupTitle, IconButton, List } from '@ismou-workspace/ui';
import { CopyIcon } from '@phosphor-icons/react';
import { useMessages } from '../../translations';
import { PopupItemRow } from './popup-item-row';

export interface SiteViewProps {
  url: string;
  items: readonly DecryptedItem[];
  siteIcons: boolean;
  onFill: (item: DecryptedItem) => void;
  onCopyPassword: (item: DecryptedItem) => void;
  onOpen: (item: DecryptedItem) => void;
  onAddLogin: () => void;
}

/** The site's logins, and what fills its forms. */
export function SiteView({
  url,
  items,
  siteIcons,
  onFill,
  onCopyPassword,
  onOpen,
  onAddLogin,
}: SiteViewProps) {
  const t = useMessages().popup;
  const site = siteOf(url);
  if (!site) return <Empty title={t.notSite} />;
  const logins = loginsForSite(items, url);
  // On plain HTTP, the secure site's logins are shown, never filled.
  const secureOnly = site.secure
    ? []
    : loginsForSite(items, url.replace(/^http:/i, 'https:')).filter(
        (item) => !logins.includes(item),
      );
  const forForms = items.filter(
    (item) => item.content.type === 'card' || item.content.type === 'identity',
  );
  const fill = (item: DecryptedItem, variant: 'tint' | 'mist') => (
    <Button size="small" variant={variant} onClick={() => onFill(item)}>
      {t.fill}
    </Button>
  );
  const copyPassword = (item: DecryptedItem) =>
    item.content.type === 'login' &&
    item.content.password && (
      <IconButton icon={CopyIcon} label={t.copyPassword} onClick={() => onCopyPassword(item)} />
    );

  return (
    <div className="grid gap-4">
      <p className="truncate px-2">{site.hostname}</p>
      {logins.length + secureOnly.length === 0 ? (
        <Empty
          title={t.noLogins}
          action={
            <Button variant="white" onClick={onAddLogin}>
              {t.addLogin}
            </Button>
          }
        >
          {t.noLoginsText}
        </Empty>
      ) : (
        <List>
          {logins.map((item) => (
            <PopupItemRow
              key={item.id}
              item={item}
              siteIcons={siteIcons}
              detail={itemSubtitle(item.content)}
              onOpen={() => onOpen(item)}
              actions={
                <>
                  {fill(item, 'tint')}
                  {copyPassword(item)}
                </>
              }
            />
          ))}
          {secureOnly.map((item) => (
            <PopupItemRow
              key={item.id}
              item={item}
              siteIcons={siteIcons}
              detail={t.secureOnly}
              onOpen={() => onOpen(item)}
              actions={copyPassword(item)}
            />
          ))}
        </List>
      )}
      {forForms.length > 0 && (
        <div>
          <GroupTitle className="px-2">{t.forForms}</GroupTitle>
          <List>
            {forForms.map((item) => (
              <PopupItemRow
                key={item.id}
                item={item}
                siteIcons={siteIcons}
                detail={itemSubtitle(item.content)}
                onOpen={() => onOpen(item)}
                actions={fill(item, 'mist')}
              />
            ))}
          </List>
        </div>
      )}
    </div>
  );
}
