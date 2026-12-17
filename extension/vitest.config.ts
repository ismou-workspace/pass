import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

export default defineConfig({
  plugins: [WxtVitest()],
  test: {
    environment: 'jsdom',
    // One worker shares the modules (the design system, its icons) between test files: loading them
    // again for each file took most of the time.
    pool: 'threads',
    isolate: false,
    server: { deps: { inline: [/@ismou-workspace\//] } },
  },
});
