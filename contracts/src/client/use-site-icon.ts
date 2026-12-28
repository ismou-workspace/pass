import { appTransport } from '@ismou-workspace/app-client';
import { fillPath } from '@ismou-workspace/contracts';
import { useQuery } from '@tanstack/react-query';
import { PASS_API_PATHS } from '../pass-api.ts';
import { useSettings } from './use-vault-data.ts';

/**
 * The picture of a site's icon (an object URL), `undefined` while it loads, when the site has
 * none, or when the settings turn icons off. Asked through the runtime's transport (the page's
 * cookie, the extension's Bearer token), once a session per site. `allowed`: what the settings
 * say, told by a client that holds no vault key (the extension's frames in pages).
 */
export function useSiteIcon(host: string | undefined, allowed?: boolean): string | undefined {
  const settings = useSettings();
  const enabled = host !== undefined && (allowed ?? settings.data?.content.siteIcons === true);
  const icon = useQuery({
    queryKey: ['site-icon', host],
    queryFn: async ({ signal }) => {
      const response = await appTransport().fetch(
        fillPath(PASS_API_PATHS.siteIcon, { host: host ?? '' }),
        { signal },
      );
      if (!response.ok) return null;
      return URL.createObjectURL(await response.blob());
    },
    enabled,
    // A picture for the session; none (the site wasn't reached) asked again after a while.
    staleTime: (query) => (query.state.data ? Number.POSITIVE_INFINITY : 5 * 60 * 1000),
    gcTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
  return enabled ? (icon.data ?? undefined) : undefined;
}
