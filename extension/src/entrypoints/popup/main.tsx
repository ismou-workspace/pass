import '../../pages/styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ExtensionApp } from '../../pages/extension-app';
import { PopupPage } from '../../pages/popup/popup-page';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element.');

createRoot(root).render(
  <StrictMode>
    <ExtensionApp>
      <div className="h-135 w-180 overflow-hidden bg-background">
        <PopupPage />
      </div>
    </ExtensionApp>
  </StrictMode>,
);
