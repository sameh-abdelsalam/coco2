import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
// Thmanyah Sans, the one font of the dashboard (owner, 2026-12-04), from the owner's own files.
import './fonts.css';
import './index.css';
import App from './App.tsx';
import { AuthGate } from './components/auth/AuthGate';
import { fontsReady } from './lib/fonts-ready';

// After a deploy the old page files are gone: a page opened from an old tab reloads once to the new
// version instead of failing with an error (Vite reports it as vite:preloadError).
window.addEventListener('vite:preloadError', (e) => {
  if (sessionStorage.getItem('coco-reloaded')) return;
  sessionStorage.setItem('coco-reloaded', '1');
  e.preventDefault();
  window.location.reload();
});
window.addEventListener('load', () => setTimeout(() => sessionStorage.removeItem('coco-reloaded'), 10_000));

// The app draws once its font is in, so no line moves when the font arrives.
void fontsReady().then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <BrowserRouter>
        <AuthGate>
          <App />
        </AuthGate>
      </BrowserRouter>
    </StrictMode>,
  ),
);
