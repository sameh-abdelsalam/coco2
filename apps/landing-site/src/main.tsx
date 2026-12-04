import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.tsx';
// Thmanyah Sans, the one font of koko (owner, 2026-12-04), from the owner's official files: 400 and 500, ss01 on titles.
import './fonts.css';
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
