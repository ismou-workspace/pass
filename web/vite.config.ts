import { ismouFavicon } from '@ismou-workspace/ui/vite';
import { phosphorIcons } from '@ismou-workspace/ui/vite/phosphor-icons';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** The pass API in development; in production it serves this client itself. */
const PASS_API_URL = 'http://localhost:4900';

export default defineConfig({
  // Relative asset addresses: the server names the app's base path in `<base>`.
  base: './',
  plugins: [react(), tailwindcss(), ismouFavicon('pass'), phosphorIcons()],
  server: {
    port: 5182,
    strictPort: true,
    proxy: {
      '/api': PASS_API_URL,
      '/.well-known': PASS_API_URL,
    },
  },
});
