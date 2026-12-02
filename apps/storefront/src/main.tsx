import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { StoreLoader } from './components/StoreLoader.tsx';
// Thmanyah Sans, the one font of koko (owner, 2026-12-03), from its package: no @font-face by hand.
import '@dawod/thmanyah-font-web/sans.css';
import './index.css';
import { startTatweel } from './utils/tatweel.ts';

// The fixed tatweel rule for headings and buttons (owner, 2026-12-02).
startTatweel();

// A photo that fails to load falls back to the empty-photo look in index.css.
document.addEventListener(
  'error',
  (e) => {
    const el = e.target;
    if (el instanceof HTMLImageElement && el.getAttribute('src')) el.removeAttribute('src');
  },
  true,
);

/**
 * StrictMode is enabled only in development.
 * In production, StrictMode adds no safety benefit but runs every
 * useEffect twice and double-invokes renders — pure overhead on mobile.
 */
const rootEl = document.getElementById('root')!;
const AppTree = (
  <ErrorBoundary>
    <StoreLoader>
      <App />
    </StoreLoader>
  </ErrorBoundary>
);

if (import.meta.env.DEV) {
  createRoot(rootEl).render(<React.StrictMode>{AppTree}</React.StrictMode>);
} else {
  createRoot(rootEl).render(AppTree);
}
