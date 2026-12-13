import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
// Thmanyah Sans, the one font of the dashboard (owner, 2026-12-04), from the owner's own files.
import './fonts.css';
import './index.css';
import './theme.css';
import App from './App.tsx';
import { AuthGate } from './components/auth/AuthGate';
import { applyColorMode } from './lib/color-mode';
import { fontsReady } from './lib/fonts-ready';

// After a deploy the old page files are gone: a page opened from an old tab reloads once to the new
// version instead of failing with an error (Vite reports it as vite:preloadError).
const reloadFlag = {
  get: () => {
    try {
      return sessionStorage.getItem('coco-reloaded');
    } catch {
      return null;
    }
  },
  set: () => {
    try {
      sessionStorage.setItem('coco-reloaded', '1');
    } catch {
      /* storage refused: the reload still happens once for this error */
    }
  },
  clear: () => {
    try {
      sessionStorage.removeItem('coco-reloaded');
    } catch {
      /* nothing to clear */
    }
  },
};
window.addEventListener('vite:preloadError', (e) => {
  if (reloadFlag.get()) return;
  reloadFlag.set();
  e.preventDefault();
  window.location.reload();
});
window.addEventListener('load', () => setTimeout(reloadFlag.clear, 10_000));

applyColorMode();

// The app draws once its font is in, so no line moves when the font arrives.
void fontsReady().then(() => {
  const root = document.getElementById('root');
  if (!root) return;
  createRoot(root).render(
    <StrictMode>
      <BrowserRouter>
        <AuthGate>
          <App />
        </AuthGate>
      </BrowserRouter>
    </StrictMode>,
  );
});
