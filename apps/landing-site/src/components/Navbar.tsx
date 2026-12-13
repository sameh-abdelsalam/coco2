import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Link } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { LINKS } from '../content';
import { NAV_TABS, useActiveTab, type NavTab } from '../nav-tabs';
import { Logo } from './Logo';
import { useLang } from '../i18n';

// A tab is a router link; "الرئيسية" also scrolls back to the top when the page is already open.
function TabLink({ tab, active, className, onClick }: { tab: NavTab; active: boolean; className: string; onClick?: () => void }) {
  const { t } = useLang();
  return (
    <Link
      to={tab.href}
      aria-current={active ? 'page' : undefined}
      onClick={() => {
        if (tab.id === 'home') window.scrollTo({ top: 0, behavior: 'smooth' });
        onClick?.();
      }}
      className={className}
    >
      {t(tab.label)}
    </Link>
  );
}

export function Navbar() {
  const { t } = useLang();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const active = useActiveTab();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <>
      <nav
        className={`fixed top-3 inset-x-3 md:inset-x-8 mx-auto max-w-[1600px] z-50 border transition-all duration-300 ${
          scrolled ? 'bg-white/95 backdrop-blur-md border-brand/40 py-3 shadow-lg' : 'bg-white/60 backdrop-blur-sm border-[#C8C8C8] py-4'
        }`}
      >
        <div className="page-wrap flex items-center justify-between">
          <Link to="/" className="inline-flex items-center" aria-label="CoCo Orders">
            <Logo />
          </Link>
          <div className="hidden lg:flex items-center gap-1 text-sm">
            {NAV_TABS.map((tab) => (
              <TabLink
                key={tab.id}
                tab={tab}
                active={active === tab.id}
                className={`px-3 py-2 transition-colors ${active === tab.id ? 'bg-brand-soft text-brand-dark' : 'text-[#333333] hover:text-brand-dark hover:bg-[#F4FBF7]'}`}
              />
            ))}
          </div>
          <div className="hidden lg:flex items-center gap-3">
            <a href={LINKS.login} className="border border-[#A8A8A8] bg-white text-[#333333] px-5 py-2 text-sm hover:border-brand transition-colors">
              {t({ ar: 'تسجيل الدخول', en: 'Sign in' })}
            </a>
            <a href={LINKS.signup} className="bg-brand text-white px-5 py-2 text-sm hover:bg-brand-dark transition-colors">
              {t({ ar: 'افتح متجرك الآن', en: 'Open your store now' })}
            </a>
          </div>
          <button
            className="lg:hidden p-2 text-[#333333] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? t({ ar: 'إغلاق القائمة', en: 'Close menu' }) : t({ ar: 'فتح القائمة', en: 'Open menu' })}
          >
            {open ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </nav>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            id="mobile-menu"
            className="fixed inset-x-3 md:inset-x-8 top-[84px] z-40 bg-white border border-brand/40 px-6 py-8 flex flex-col gap-6 shadow-xl lg:hidden text-start"
          >
            <nav className="flex flex-col gap-1 text-base">
              {NAV_TABS.map((tab) => (
                <TabLink
                  key={tab.id}
                  tab={tab}
                  active={active === tab.id}
                  onClick={() => setOpen(false)}
                  className={`px-3 py-2.5 ${active === tab.id ? 'bg-brand-soft text-brand-dark' : 'text-[#333333]'}`}
                />
              ))}
            </nav>
            <a href={LINKS.signup} className="bg-brand text-white py-3 text-center text-sm">
              {t({ ar: 'افتح متجرك الآن', en: 'Open your store now' })}
            </a>
            <a href={LINKS.login} className="border border-[#A8A8A8] text-[#333333] py-3 text-center text-sm">
              {t({ ar: 'تسجيل الدخول', en: 'Sign in' })}
            </a>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
