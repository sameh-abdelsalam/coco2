// CoCo Orders intro site shell: the landing page at / and policy pages (/privacy, /terms, /refund, /data-deletion) and the AI guide (/ai).
import { useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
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
          <Route path="*" element={<LandingPage />} />
        </Routes>
      </main>
      <Footer />
    </div>
  );
}
