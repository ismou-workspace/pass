import type { RequirePermissions } from '@ismou-workspace/app-server';
import {
  PASS_API_PATHS,
  type PinRefusal,
  UnlockKeyAttemptSchema,
  UnlockKeyInputSchema,
  type UnlockKeySecret,
} from '@ismou-workspace/pass-contracts';
import { limitUploadSize, validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { UnlockKeyService } from './unlock-key.service';

export interface UnlockKeyRoutesOptions {
  unlockKeyService: UnlockKeyService;
  requirePermissions: RequirePermissions;
}

/** A verifier, and nothing else. */
const limitAttempt = limitUploadSize(16 * 1024, 'This request is too large.');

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
      limitAttempt,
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
      limitAttempt,
      validate('json', UnlockKeyAttemptSchema),
      (context) => {
        const result = service.secret(
          context.get('current').account.id,
          context.req.param('unlockKeyId'),
          context.req.valid('json').verifier,
        );
        if ('attemptsLeft' in result) {
          const refusal = { error: { message: 'The PIN is wrong.' }, ...result };
          return context.json(refusal satisfies PinRefusal, 403);
        }
        return context.json(result satisfies UnlockKeySecret);
      },
    );
}
