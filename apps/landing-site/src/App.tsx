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

const PAGE_TITLES: Record<string, string> = {
  '/': 'CoCo Orders | متجرك وطلباتك في مكان واحد',
  '/privacy': 'سياسة الخصوصية | CoCo Orders',
  '/terms': 'الشروط والأحكام | CoCo Orders',
  '/refund': 'سياسة الاسترجاع والإلغاء | CoCo Orders',
  '/data-deletion': 'حذف البيانات | CoCo Orders',
  '/ai': 'CoCo Orders: store design for AI tools',
};

// Every page names itself in the tab and points search engines at its own canonical address;
// an unknown address is a real not-found page, never the landing page wearing its URL.
function usePageHead() {
  const { pathname } = useLocation();
  useEffect(() => {
    document.title = PAGE_TITLES[pathname] || 'الصفحة غير موجودة | CoCo Orders';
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
  }, [pathname]);
}

function NotFound() {
  return (
    <div className="page-wrap pb-24 text-center space-y-4">
      <h1 className="text-3xl md:text-4xl text-[#333333]">الصفحة غير موجودة</h1>
      <p className="text-[#555555]">الرابط الذي تبحث عنه غير موجود أو تم نقله.</p>
      <Link to="/" className="inline-block bg-brand text-white px-6 py-3 hover:bg-brand-dark transition-colors">
        العودة إلى الرئيسية
      </Link>
    </div>
  );
}

// A new page starts at the top; a link to a section (/#faq) scrolls to that section.
function useScrollOnRoute() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [pathname, hash]);
}

export default function App() {
  useScrollOnRoute();
  usePageHead();
  return (
    <div className="min-h-screen bg-white text-[#333333] selection:bg-brand selection:text-white" dir="rtl">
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
    </div>
  );
}
