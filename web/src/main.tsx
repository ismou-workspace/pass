import './styles.css';
import { PlatformProvider } from '@ismou-workspace/app-react';
import { memoryKeyStore, VaultSessionProvider } from '@ismou-workspace/pass-contracts/client';
import { createQueryClient } from '@ismou-workspace/web-kit';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { appRoutes } from './app.router';
import { frameSignIn } from './features/settings/frame-sign-in';

const queryClient = createQueryClient();
const router = createBrowserRouter(appRoutes);
const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing #root element.');

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <PlatformProvider {...frameSignIn(window.location.pathname)}>
        {/* The vault key stays in this page's memory: a reload locks. */}
        <VaultSessionProvider store={memoryKeyStore}>
          <RouterProvider router={router} />
        </VaultSessionProvider>
      </PlatformProvider>
    </QueryClientProvider>
  </StrictMode>,
);
