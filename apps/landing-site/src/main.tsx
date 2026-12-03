import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.tsx';
// Thmanyah Sans, the one font of koko (owner, 2026-12-03), from its package: no @font-face by hand.
// The platform name only (Latin, Bold): Arimo is Liberation Sans under its Google Fonts name.
import '@dawod/thmanyah-font-web/sans.css';
import '@fontsource/arimo/latin-700.css';
import './index.css';
import { startTatweel } from './tatweel.ts';

// The fixed tatweel rule for headings and buttons (owner, 2026-12-02).
startTatweel();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
