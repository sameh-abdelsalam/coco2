import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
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
