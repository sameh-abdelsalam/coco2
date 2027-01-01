// CoCo Orders intro site shell: the landing page at / and policy pages (/privacy, /terms, /refund, /data-deletion) and the AI guide (/ai).
import { lazy, memo, Suspense, useEffect, useRef } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { Calculator } from './components/Calculator';
import { CalculatorPopup } from './components/CalculatorPopup';
import { Steps } from './components/Steps';
import { Features } from './components/Features';
import { Plans } from './components/Plans';
import { Faq } from './components/Faq';
import { Contact } from './components/Contact';
import { Cta } from './components/Cta';
import { Footer } from './components/Footer';
import { LangSwitch } from './components/LangSwitch';
import { useLang, type T } from './i18n';
import { scrollToTarget } from './smooth-scroll';

// A tab opened before a deploy asks for page files that are gone: reload once for the new version. A second failure in
// the same minute is shown as an error, never a reload loop.
function reloadOnce(error: unknown): Promise<never> {
  let last = 0;
  try {
    last = Number(sessionStorage.getItem('page-reload') ?? 0);
    if (Date.now() - last < 60_000) throw error;
    sessionStorage.setItem('page-reload', String(Date.now()));
  } catch (e) {
    if (e === error) throw error;
    // Blocked storage: reload once anyway; the new page either loads or shows its error.
  }
  window.location.reload();
  return new Promise(() => {});
}

// The policy pages and the AI guide are long texts few visitors open: each is its own file, fetched
// quietly after the landing page is up, so the first load stays small and their links open at once.
const PAGES = [
  { path: '/privacy', load: () => import('./components/PrivacyPage').then((x) => ({ default: x.PrivacyPage })) },
  { path: '/coco-pay-privacy', load: () => import('./components/CocoPayPrivacyPage').then((x) => ({ default: x.CocoPayPrivacyPage })) },
  { path: '/terms', load: () => import('./components/TermsPage').then((x) => ({ default: x.TermsPage })) },
  { path: '/refund', load: () => import('./components/RefundPage').then((x) => ({ default: x.RefundPage })) },
  { path: '/data-deletion', load: () => import('./components/DataDeletionPage').then((x) => ({ default: x.DataDeletionPage })) },
  { path: '/ai', load: () => import('./components/AiGuidePage').then((x) => ({ default: x.AiGuidePage })) },
].map((p) => ({ ...p, Page: lazy(() => p.load().catch(reloadOnce)) }));

function usePreloadPages() {
  useEffect(() => {
    const id = setTimeout(() => PAGES.forEach((p) => p.load().catch(() => {})), 2500);
    return () => clearTimeout(id);
  }, []);
}

// memo: a header link changes only the address, so the whole page is not drawn again under the scroll.
const LandingPage = memo(function LandingPage() {
  return (
    <>
      <Hero />
      <Calculator />
      <Steps />
      <Features />
      <Plans />
      <Faq />
      <Contact />
      <Cta />
      <CalculatorPopup />
    </>
  );
});

const PAGE_TITLES: Record<string, T> = {
  '/': { ar: 'CoCo Orders | متجرك وطلباتك في مكان واحد', en: 'CoCo Orders | Your store and orders in one place' },
  '/privacy': { ar: 'سياسة الخصوصية | CoCo Orders', en: 'Privacy policy | CoCo Orders' },
  '/coco-pay-privacy': { ar: 'سياسة خصوصية كوكو باي | CoCo Orders', en: 'CoCo Pay privacy policy | CoCo Orders' },
  '/terms': { ar: 'الشروط والأحكام | CoCo Orders', en: 'Terms and conditions | CoCo Orders' },
  '/refund': { ar: 'سياسة الاسترجاع والإلغاء | CoCo Orders', en: 'Refund and cancellation | CoCo Orders' },
  '/data-deletion': { ar: 'حذف البيانات | CoCo Orders', en: 'Data deletion | CoCo Orders' },
  '/ai': { ar: 'CoCo Orders: store design for AI tools', en: 'CoCo Orders: store design for AI tools' },
};

// Every page names itself in the tab and points search engines at its own canonical address;
// an unknown address is a real not-found page, never the landing page wearing its URL.
function usePageHead() {
  const { pathname } = useLocation();
  const { lang } = useLang();
  useEffect(() => {
    const title = PAGE_TITLES[pathname];
    document.title = title ? title[lang] : lang === 'ar' ? 'الصفحة غير موجودة | CoCo Orders' : 'Page not found | CoCo Orders';
    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = `https://cocoorders.com${pathname === '/' ? '/' : pathname}`;
    let robots = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement('meta');
      robots.name = 'robots';
      document.head.appendChild(robots);
    }
    robots.content = PAGE_TITLES[pathname] ? 'index, follow' : 'noindex, follow';
  }, [pathname, lang]);
}

function NotFound() {
  const { t } = useLang();
  return (
    <div className="page-wrap pb-24 text-center space-y-4">
      <h1 className="text-3xl md:text-4xl text-[#333333]">{t({ ar: 'الصفحة مش موجودة', en: 'Page not found' })}</h1>
      <p className="text-[#555555]">{t({ ar: 'الصفحة دي مش موجودة أو اتنقلت', en: 'The link you are looking for does not exist or has moved' })}</p>
      <Link to="/" className="inline-block bg-brand text-white px-6 py-3 hover:bg-brand-dark transition-colors">
        {t({ ar: 'ارجع للرئيسية', en: 'Back to home' })}
      </Link>
    </div>
  );
}

// A new page opens in place at once; a link inside the open page glides to its section (or to the top).
// `key` changes on every click, so pressing the same link again scrolls again.
function useScrollOnRoute() {
  const { pathname, hash, key } = useLocation();
  const shownPage = useRef('');
  useEffect(() => {
    const samePage = shownPage.current === pathname;
    shownPage.current = pathname;
    scrollToTarget((hash && document.getElementById(hash.slice(1))) || 0, !samePage);
  }, [pathname, hash, key]);
}

export default function App() {
  useScrollOnRoute();
  usePageHead();
  usePreloadPages();
  return (
    <div className="min-h-screen bg-white text-[#333333] selection:bg-brand selection:text-white">
      <Navbar />
      <main className="pt-24 lg:pt-32">
        <Suspense fallback={<div className="min-h-screen" />}>
          <Routes>
            {PAGES.map(({ path, Page }) => (
              <Route key={path} path={path} element={<Page />} />
            ))}
            <Route path="/" element={<LandingPage />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      <Footer />
      <LangSwitch />
    </div>
  );
}
