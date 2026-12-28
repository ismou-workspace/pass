import { PASS_TOPICS } from '@ismou-workspace/pass-contracts';
import { useSettings } from '@ismou-workspace/pass-contracts/client';
import { type DecryptedItem, healthOf, webDigest } from '@ismou-workspace/pass-contracts/vault';
import { useQuery } from '@tanstack/react-query';

const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * What is wrong with the passwords, computed on the device. Under the items' root: locking drops
 * it with them.
 */
export function useHealth(items: readonly DecryptedItem[]) {
  const settings = useSettings().data?.content;
  const signature = `${settings?.health?.checkedAt ?? ''}|${items
    .map((item) => `${item.id}:${item.revision}`)
    .join()}`;
  return useQuery({
    queryKey: [PASS_TOPICS.items, 'health', signature],
    queryFn: () => healthOf(items, settings as NonNullable<typeof settings>, webDigest, breathe),
    enabled: settings !== undefined && items.length > 0,
    // The last one stays while the next is counted.
    placeholderData: (previous) => previous,
    staleTime: Number.POSITIVE_INFINITY,
  }).data;
}
