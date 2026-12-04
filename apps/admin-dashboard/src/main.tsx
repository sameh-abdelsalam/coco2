import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
// Thmanyah Serif Text, the one font of the dashboard (owner, 2026-12-04), from the owner's own files.
import './fonts.css';
import './index.css';
import App from './App.tsx';
import { AuthGate } from './components/auth/AuthGate';
import { startTatweel } from './lib/tatweel';
import { fontsReady } from './lib/fonts-ready';

// The fixed tatweel rule (tatweel.ts).
startTatweel();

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
