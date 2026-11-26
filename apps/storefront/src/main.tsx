import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { StoreLoader } from './components/StoreLoader.tsx';
import './index.css';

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
  createRoot(rootEl).render(
    <React.StrictMode>
      {AppTree}
    </React.StrictMode>
  );
} else {
  createRoot(rootEl).render(AppTree);
}
