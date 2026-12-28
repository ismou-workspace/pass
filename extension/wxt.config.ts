import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

/**
 * The public half of the key Chromium derives the extension's id from
 * (`bkkhmjadciohmapinhnpochajdginfim`): unpacked anywhere, the id stays, and so does the address
 * the core sends sign-ins back to (`https://<id>.chromiumapp.org/oauth`, the built-in client
 * `ismou-pass-browser`). Firefox's id is `FIREFOX_ID`, its address the SHA-1 of it.
 */
const CHROME_KEY =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAwrOSMD1AALo07pztEwMKN6No9WMlTNMT0jdnMf0NiG3hws3zC/lg7IYBvZvBgtvaiva9mcCjPMPvkUpN4tB1HQjYtQA2ZH1r//wiOjYN3hqu9tbajdy+TTOTvgCRHH3tEXF/k0mID53VUPg6SJwK7y5agNRrgN5qv2tYYGWPtH16BOVjCCBKZJVTKT3jPLzKM+PwIh+T/wGWnOCeAbT9jT74WhiFygWWhy41LpWZU/C51Qrmk3lfQFNJ2h8sniKDndNE9e14I6opLRwIIWeFBlVeY8GuZ2Avr680PQhX9XucE/qa4haGhnU/ma7xunVmwjqP9jviIHAKfNtr8SIN2wIDAQAB';
const FIREFOX_ID = 'pass@ismou.net';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  imports: false,
  manifestVersion: 3,
  manifest: ({ browser }) => ({
    name: 'Ismou Pass',
    description: 'Your Ismou passwords, codes and passkeys, filled in where you sign in.',
    // `clipboardWrite`, and Chromium's `offscreen` document: copying, and clearing 30 s later.
    permissions: [
      'storage',
      'identity',
      'alarms',
      'idle',
      'activeTab',
      'clipboardWrite',
      ...(browser === 'firefox' ? [] : ['offscreen']),
    ],
    // Every site: Pass finds the fields to fill wherever you sign in, and reaches your Ismou.
    host_permissions: ['<all_urls>'],
    icons: { 16: 'icon/16.png', 32: 'icon/32.png', 48: 'icon/48.png', 128: 'icon/128.png' },
    action: {
      default_title: 'Ismou Pass',
      default_icon: { 16: 'icon/16.png', 32: 'icon/32.png' },
    },
    commands: {
      autofill: {
        suggested_key: { default: 'Ctrl+Shift+L', mac: 'Command+Shift+L' },
        description: 'Fill in the login of this page',
      },
    },
    // The key derivation (Argon2id) runs in WebAssembly.
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
    },
    // The suggestions and the notifications are frames of the extension in the page: the page
    // can't read them.
    web_accessible_resources: [
      { resources: ['menu.html', 'notification.html'], matches: ['<all_urls>'] },
    ],
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            // 140: content scripts in the page's world (passkeys, 128), data collection declared (140).
            gecko: {
              id: FIREFOX_ID,
              strict_min_version: '140.0',
              // Nothing reaches its makers: the vault goes, encrypted, to the person's own Ismou.
              data_collection_permissions: { required: ['none'] },
            },
          },
        }
      : // 120: alarms of half a minute.
        { key: CHROME_KEY, minimum_chrome_version: '120' }),
  }),
  // `ismou-pass-1.0.0-chrome.zip`: what each release attaches.
  zip: { artifactTemplate: 'ismou-pass-{{version}}-{{browser}}.zip', zipSources: false },
  vite: () => ({ plugins: [tailwindcss()] }),
});
