// CoCo Orders intro site shell: the landing page at / and policy pages (/privacy, /terms, /refund, /data-deletion) and the AI guide (/ai).
import { useEffect } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { Highlights } from './components/Highlights';
import { Features } from './components/Features';
import { Plans } from './components/Plans';
import { Faq } from './components/Faq';
import { Contact } from './components/Contact';
import { Cta } from './components/Cta';
import { Footer } from './components/Footer';
import { LangSwitch } from './components/LangSwitch';
import { useLang, type T } from './i18n';
import { PrivacyPage } from './components/PrivacyPage';
import { DataDeletionPage } from './components/DataDeletionPage';
import { TermsPage } from './components/TermsPage';
import { RefundPage } from './components/RefundPage';
import { AiGuidePage } from './components/AiGuidePage';

function LandingPage() {
  return (
    <>
      <Hero />
      <Highlights />
      <Features />
      <Plans />
      <Faq />
      <Contact />
      <Cta />
    </>
  );
}

const PAGE_TITLES: Record<string, T> = {
  '/': { ar: 'CoCo Orders | متجرك وطلباتك في مكان واحد', en: 'CoCo Orders | Your store and orders in one place' },
  '/privacy': { ar: 'سياسة الخصوصية | CoCo Orders', en: 'Privacy policy | CoCo Orders' },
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

// A new page starts at the top; a link to a section (/#faq) scrolls to that section.
function useScrollOnRoute() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
    // Instant: the page's smooth scrolling would otherwise show it sliding up from the old position.
    else window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname, hash]);
}

export default function App() {
  useScrollOnRoute();
  usePageHead();
  return (
    <div className="min-h-screen bg-white text-[#333333] selection:bg-brand selection:text-white">
      <Navbar />
      <main className="pt-24 lg:pt-32">
        <Routes>
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/refund" element={<RefundPage />} />
          <Route path="/data-deletion" element={<DataDeletionPage />} />
          <Route path="/ai" element={<AiGuidePage />} />
          <Route path="/" element={<LandingPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
      <LangSwitch />
    </div>
  );
}
