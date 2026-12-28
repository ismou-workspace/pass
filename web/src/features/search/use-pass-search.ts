import type { LocalSearch } from '@ismou-workspace/app-react';
import { useItems, useVaultSession } from '@ismou-workspace/pass-contracts/client';
import { compareItems, matchesSearch } from '@ismou-workspace/pass-contracts/vault';
import { itemPath } from '../../app.paths';

const RESULTS = 8;

/**
 * The bar's search, answered by the page itself: titles and addresses of items, never anything
 * else of them, and nothing while locked.
 */
export function usePassSearch(): LocalSearch {
  const { state } = useVaultSession();
  const items = useItems().data?.items;
  return (query) => {
    if (state.status !== 'unlocked') return { locked: true };
    return {
      locked: false,
      results: (items ?? [])
        .filter((item) => !item.trashedAt && matchesSearch(item.content, query))
        .sort(compareItems)
        .slice(0, RESULTS)
        .map((item) => ({ title: item.content.title, path: itemPath(item.id) })),
    };
  };
}
