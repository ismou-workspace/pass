import './styles.css';
import { PlatformProvider } from '@ismou-workspace/app-react';
import { memoryKeyStore, VaultSessionProvider } from '@ismou-workspace/pass-contracts/client';
import { appBasePath, createQueryClient } from '@ismou-workspace/web-kit';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { appRoutes } from './app.router';

const queryClient = createQueryClient();
// Under the app's base path when a gateway serves it on a shared host.
const router = createBrowserRouter(appRoutes, { basename: appBasePath() || undefined });
const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing #root element.');

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <PlatformProvider>
        {/* The vault key stays in this page's memory: a reload locks. */}
        <VaultSessionProvider store={memoryKeyStore}>
          <RouterProvider router={router} />
        </VaultSessionProvider>
      </PlatformProvider>
    </QueryClientProvider>
  </StrictMode>,
);
