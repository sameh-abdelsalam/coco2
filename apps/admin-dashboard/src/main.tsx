import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
// Thmanyah Sans, the one font of koko (owner, 2026-12-03), from its package: no @font-face by
// hand, and no font file outside git, so CI and the deploy build it the same as this machine.
// (The owner's own official files were tried on 2026-12-04 and dropped for that reason: the
// licence forbids redistributing them, so they cannot be committed.)
import '@dawod/thmanyah-font-web/sans.css';
// The platform name only (Latin, Bold): Arimo is Liberation Sans under its Google Fonts name,
// same designer and same letterforms, so one small latin-700 file covers "CoCo Orders".
import '@fontsource/arimo/latin-700.css';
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
