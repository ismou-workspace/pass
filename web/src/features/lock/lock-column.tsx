import { AppIcon } from '@ismou-workspace/ui';
import type { ReactNode } from 'react';

/** The column of the screens before the vault: Pass's icon, what is asked, how. */
export function LockColumn({
  title,
  text,
  children,
}: {
  title: string;
  text?: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto grid w-full max-w-100 justify-items-center gap-4 text-center">
      <AppIcon app="pass" size={88} />
      <h1 className="text-title">{title}</h1>
      {text && <p>{text}</p>}
      <div className="grid w-full justify-items-stretch gap-4 text-left">{children}</div>
    </div>
  );
}
