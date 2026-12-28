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
      {/* The browser sizes its popup after the page: always this. */}
      <div className="h-145 w-95 overflow-hidden">
        <PopupPage />
      </div>
    </ExtensionApp>
  </StrictMode>,
);
