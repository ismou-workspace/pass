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
      <div className="max-h-150 min-h-80 w-96 overflow-y-auto bg-panel">
        <PopupPage />
      </div>
    </ExtensionApp>
  </StrictMode>,
);
