import type { RequirePermissions } from '@ismou-workspace/app-server';
import { PASS_API_PATHS } from '@ismou-workspace/pass-contracts';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { SiteIconService } from './site-icon.service';

export interface SiteIconRoutesOptions {
  siteIconService: SiteIconService;
  requirePermissions: RequirePermissions;
}

/** Sites' icons, for signed-in accounts only: never a fetcher of the web for anyone. */
export function createSiteIconRoutes({
  siteIconService,
  requirePermissions,
}: SiteIconRoutesOptions) {
  return new Hono().get(PASS_API_PATHS.siteIcon, requirePermissions(), async (context) => {
    const icon = await siteIconService.icon(context.req.param('host').toLowerCase());
    if (!icon) throw new HTTPException(404, { message: 'This site has no icon.' });
    return context.body(new Uint8Array(icon.body), 200, {
      'Content-Type': icon.contentType,
      'Cache-Control': 'private, max-age=604800',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
  });
}
