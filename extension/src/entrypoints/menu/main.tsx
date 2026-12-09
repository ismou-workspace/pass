import '../../pages/styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ExtensionApp } from '../../pages/extension-app';
import { MenuPage } from '../../pages/menu/menu-page';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element.');
// Its token: what the background issued to the field's frame (the page never sees it).
const token = window.location.hash.slice(1);

createRoot(root).render(
  <StrictMode>
    <ExtensionApp>
      <div className="bg-popover text-popover-foreground">
        <MenuPage token={token} />
      </div>
    </ExtensionApp>
  </StrictMode>,
);
