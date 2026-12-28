import type { RequirePermissions } from '@ismou-workspace/app-server';
import { type ExtensionBuilds, PASS_API_PATHS } from '@ismou-workspace/pass-contracts';
import { Hono } from 'hono';
import type { ExtensionBuildService } from './extension-build.service';

export interface ExtensionBuildRoutesOptions {
  extensionBuildService: ExtensionBuildService;
  requirePermissions: RequirePermissions;
}

const CONTENT_TYPES = { chrome: 'application/zip', firefox: 'application/x-xpinstall' } as const;

/** The browser extension, downloaded through this server. */
export function createExtensionBuildRoutes({
  extensionBuildService: service,
  requirePermissions,
}: ExtensionBuildRoutesOptions) {
  const signedIn = requirePermissions('account:read');

  return new Hono()
    .get(PASS_API_PATHS.extensionBuilds, signedIn, async (context) =>
      context.json((await service.list()) satisfies ExtensionBuilds),
    )
    .get(PASS_API_PATHS.extensionBuild, signedIn, async (context) => {
      const name = context.req.param('file');
      const { browser, body } = await service.file(name);
      // A listed name holds nothing a header could be broken with.
      return context.body(new Uint8Array(body), 200, {
        'Content-Type': CONTENT_TYPES[browser],
        'Content-Disposition': `attachment; filename="${name}"`,
        'Cache-Control': 'private, max-age=3600',
      });
    });
}
