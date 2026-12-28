import type { SignInMode } from '@ismou-workspace/app-react';
import { PASS_WEB_PATHS } from '../../app.paths';
import { FrameSignedOut } from './frame-signed-out';

/**
 * A page framed by Settings can't sign in there: it offers Pass in a new tab, and the session is
 * read again when this window gets the focus back.
 */
export function frameSignIn(pathname: string): { signIn?: SignInMode } {
  if (!pathname.startsWith(PASS_WEB_PATHS.settingsFrame)) return {};
  return {
    signIn: {
      kind: 'popup',
      returnPath: PASS_WEB_PATHS.items,
      signedOut: () => <FrameSignedOut />,
    },
  };
}
