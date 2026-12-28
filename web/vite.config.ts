import { readFileSync } from 'node:fs';
import { ismouPage } from '@ismou-workspace/ui/vite';
import { phosphorIcons } from '@ismou-workspace/ui/vite/phosphor-icons';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const { version } = JSON.parse(readFileSync('../ismou-app.json', 'utf-8')) as { version: string };

/** The pass API in development; in production it serves this client itself. */
const PASS_API_URL = 'http://localhost:4900';

export default defineConfig({
  define: { __PASS_VERSION__: JSON.stringify(version) },
  plugins: [react(), tailwindcss(), ismouPage('pass'), phosphorIcons()],
  server: {
    port: 5182,
    strictPort: true,
    proxy: {
      '/api': PASS_API_URL,
      '/.well-known': PASS_API_URL,
    },
  },
});
