import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { domAnimation, LazyMotion } from 'motion/react';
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
        {/* Only the animation features the site uses (with motion/react-m), not the whole library. */}
        <LazyMotion features={domAnimation} strict>
          <App />
        </LazyMotion>
      </LangProvider>
    </BrowserRouter>
  </StrictMode>,
);
