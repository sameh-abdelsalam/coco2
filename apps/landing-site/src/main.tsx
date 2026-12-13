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

// Opening or refreshing the page always starts at the hero (owner, 2026-12-13): no remembered scroll, no jump to a #section.
// A refresh always opens at the hero (owner, 2026-12-13); a link to a section (#plans) still opens that section.
const reloaded = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'reload';
if (reloaded) {
  history.scrollRestoration = 'manual';
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  window.scrollTo(0, 0);
}

startSmoothScroll();

// Splash (index.html): the logo shows once its font is in, stays a moment, then fades out over the page.
const splash = document.getElementById('splash');
if (splash) {
  document.fonts
    .load("500 1em 'Thmanyah Sans'")
    .catch(() => undefined)
    .then(() => {
      splash.dataset.ready = '';
      setTimeout(() => {
        splash.dataset.done = '';
        setTimeout(() => splash.remove(), 400);
      }, 900);
    });
}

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
