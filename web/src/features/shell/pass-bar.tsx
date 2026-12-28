import { AppBar, type AppBarProps } from '@ismou-workspace/app-react';
import type { ReactNode } from 'react';
import { useMessages } from '../../translations';

/** The bar of every page of Pass: its search, and what may be added. */
export function PassBar({ add, instead }: { add: AppBarProps['add']; instead?: ReactNode }) {
  const t = useMessages();
  return (
    <AppBar
      placeholder={t.frame.search}
      {...(add && { add })}
      {...(instead !== undefined && { instead })}
    />
  );
}
