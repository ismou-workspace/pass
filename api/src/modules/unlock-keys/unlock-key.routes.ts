import type { RequirePermissions } from '@ismou-workspace/app-server';
import {
  PASS_API_PATHS,
  UnlockKeyAttemptSchema,
  UnlockKeyInputSchema,
  type UnlockKeySecret,
} from '@ismou-workspace/pass-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { UnlockKeyService } from './unlock-key.service';

export interface UnlockKeyRoutesOptions {
  unlockKeyService: UnlockKeyService;
  requirePermissions: RequirePermissions;
}

/** The devices' PINs (`PASS_API_PATHS.unlockKeys`): the session's account's only. */
export function createUnlockKeyRoutes({
  unlockKeyService: service,
  requirePermissions,
}: UnlockKeyRoutesOptions) {
  const signedIn = requirePermissions();

  return new Hono()
    .post(
      PASS_API_PATHS.unlockKeys,
      signedIn,
      validate('json', UnlockKeyInputSchema),
      (context) => {
        const key = service.register(
          context.get('current').account.id,
          context.req.valid('json').verifier,
        );
        return context.json(key satisfies UnlockKeySecret, 201);
      },
    )
    .delete(PASS_API_PATHS.unlockKeys, signedIn, (context) => {
      service.forgetAll(context.get('current').account.id);
      return context.body(null, 204);
    })
    .delete(PASS_API_PATHS.unlockKey, signedIn, (context) => {
      service.forget(context.get('current').account.id, context.req.param('unlockKeyId'));
      return context.body(null, 204);
    })
    .post(
      PASS_API_PATHS.unlockKeySecret,
      signedIn,
      validate('json', UnlockKeyAttemptSchema),
      (context) => {
        const key = service.secret(
          context.get('current').account.id,
          context.req.param('unlockKeyId'),
          context.req.valid('json').verifier,
        );
        return context.json(key satisfies UnlockKeySecret);
      },
    );
}
