import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.tsx';
import { LangProvider } from './i18n';
// Thmanyah Sans, the one font of CoCo Orders (owner, 2026-12-04), from the owner's official files: 400 and 500, ss01 on titles.
import './fonts.css';
import './index.css';
import { startSmoothScroll } from './smooth-scroll';

startSmoothScroll();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <LangProvider>
        <App />
      </LangProvider>
    </BrowserRouter>
  </StrictMode>,
);
