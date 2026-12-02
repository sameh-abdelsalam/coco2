import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
// Thmanyah Sans, the one font of koko (owner, 2026-12-03), from its package: no @font-face by hand.
import '@dawod/thmanyah-font-web/sans.css';
import './index.css';
import App from './App.tsx';
import { AuthGate } from './components/auth/AuthGate';
import { startTatweel } from './lib/tatweel';

// The fixed tatweel rule for headings and buttons (owner, 2026-12-02).
startTatweel();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthGate>
        <App />
      </AuthGate>
    </BrowserRouter>
  </StrictMode>,
);
