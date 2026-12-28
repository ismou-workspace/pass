import {
  useItems,
  useRememberGenerated,
  useSettings,
  useVaultKey,
  useVaults,
} from '@ismou-workspace/pass-contracts/client';
import {
  DEFAULT_SETTINGS,
  decryptItems,
  decryptSettings,
  decryptVaults,
  type PassphraseLanguage,
} from '@ismou-workspace/pass-contracts/vault';
import { useLocale } from '@ismou-workspace/translations/react';
import { useQuery } from '@tanstack/react-query';
import { browser } from 'wxt/browser';
import { ask } from '../../shared/messaging';
import { local } from '../../shared/storage';

/** The copy the background keeps on the device, for when Pass' server is silent. */
function useDeviceCopy() {
  const key = useVaultKey();
  return useQuery({
    queryKey: ['device-copy'],
    queryFn: async () => {
      if (!key) return null;
      const [items, vaults, settings] = await Promise.all([
        local.get('items'),
        local.get('vaults'),
        local.get('settings'),
      ]);
      if (!items || !vaults || !settings) return null;
      return {
        items: (await decryptItems(key, items)).items,
        vaults: await decryptVaults(key, vaults),
        settings: (await decryptSettings(key, settings)).content,
      };
    },
    enabled: key !== undefined,
  });
}

/** What the popup shows: Pass' latest, else what the device keeps. */
export function usePopupVault() {
  const items = useItems();
  const vaults = useVaults();
  const settings = useSettings();
  const copy = useDeviceCopy();
  const all = items.data?.items ?? copy.data?.items;
  return {
    items: all?.filter((item) => item.trashedAt === null) ?? [],
    vaults: vaults.data ?? copy.data?.vaults ?? [],
    settings: settings.data?.content ?? copy.data?.settings ?? DEFAULT_SETTINGS,
    pending: all === undefined && items.isPending,
    error: all === undefined ? items.error : null,
    offline: items.isError && all !== undefined,
  };
}

export type PopupVaultData = ReturnType<typeof usePopupVault>;

/** The tab the popup opened over: the site it suggests for, where it fills. */
export function useActiveTab() {
  return useQuery({
    queryKey: ['active-tab'],
    queryFn: async () => {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      return { id: tab?.id, url: tab?.url ?? '' };
    },
    staleTime: Number.POSITIVE_INFINITY,
  });
}

export function useLanguage(): PassphraseLanguage {
  return useLocale() === 'fr' ? 'fr' : 'en';
}

/** Keeps a generated password used here in the history, the site it went to with it. */
export function useRemember(site: string) {
  const remember = useRememberGenerated();
  return (password: string) => remember(password, site);
}

/** The background reads the vault again after a change, so that fields' menus know it. */
export function refreshBackground(): void {
  void ask('refresh-vault', {}).catch(() => {});
}
