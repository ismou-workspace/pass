import '../../pages/styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ExtensionApp } from '../../pages/extension-app';
import { NotificationPage } from '../../pages/notification/notification-page';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element.');
const token = window.location.hash.slice(1);

createRoot(root).render(
  <StrictMode>
    <ExtensionApp>
      <div className="bg-popover text-popover-foreground">
        <NotificationPage token={token} />
      </div>
    </ExtensionApp>
  </StrictMode>,
);
