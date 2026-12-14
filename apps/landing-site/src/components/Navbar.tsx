import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronLeft, CircleHelp, House, Mail, Menu, MessageCircle, Sparkles, Tag, X } from 'lucide-react';
import { LINKS } from '../content';
import { NAV_TABS, useActiveTab, type NavTab } from '../nav-tabs';
import { Logo } from './Logo';
import { kashida } from '../kashida';
import { SiFacebook, SiWhatsapp } from 'react-icons/si';
import { useLang } from '../i18n';

// The open menu shows an icon before each tab.
const TAB_ICONS: Record<string, typeof House> = { home: House, features: Sparkles, plans: Tag, faq: CircleHelp, contact: MessageCircle };

// A tab is a router link; App.tsx scrolls to its section (or to the top) on every click.
function TabLink({
  tab,
  active,
  className,
  onClick,
  icon,
  trail,
}: {
  tab: NavTab;
  active: boolean;
  className: string;
  onClick?: (e: MouseEvent) => void;
  icon?: ReactNode;
  trail?: ReactNode;
}) {
  const { t } = useLang();
  return (
    <Link to={tab.href} aria-current={active ? 'page' : undefined} onClick={onClick} className={className}>
      {icon}
      {/* Header and menu links: joined letters (ss01) and one tatweel (owner, 2026-12-13). */}
      <span className="[font-feature-settings:'ss01']">{kashida(t(tab.label))}</span>
      {trail}
    </Link>
  );
}

export function Navbar() {
  const { t } = useLang();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const active = useActiveTab();
  const navigate = useNavigate();

  // The page never scrolls behind an open menu (owner, 2026-12-13).
  useEffect(() => {
    if (!open) return;
    const kept = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = kept;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    // The menu and its toggle hide at lg: without this the body would stay scroll-locked.
    const wide = window.matchMedia('(min-width: 1024px)');
    const onWide = () => wide.matches && setOpen(false);
    document.addEventListener('keydown', onKey);
    wide.addEventListener('change', onWide);
    return () => {
      document.removeEventListener('keydown', onKey);
      wide.removeEventListener('change', onWide);
    };
  }, [open]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <>
      <nav
        data-menu-open={open}
        className={`fixed top-3 inset-x-3 md:inset-x-8 mx-auto max-w-[1600px] z-50 border transition-all duration-300 ${
          open ? 'border-white/15 py-3' : scrolled ? 'bg-white/95 backdrop-blur-md border-brand/40 py-3 shadow-lg' : 'bg-white/60 backdrop-blur-sm border-[#C8C8C8] py-4'
        }`}
      >
        <div className="page-wrap flex items-center justify-between">
          <Link to="/" className="inline-flex items-center" aria-label="CoCo Orders">
            <Logo light={open} />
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
            className={`lg:hidden p-2 ${open ? 'text-white' : 'text-[#333333]'} focus:outline-none focus-visible:ring-2 focus-visible:ring-brand`}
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
          /* A press anywhere outside the menu closes it (owner, 2026-12-13). */
          <m.div
            key="menu-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm lg:hidden"
          />
        )}
        {open && (
          <m.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            key="mobile-menu"
            id="mobile-menu"
            className="fixed inset-x-3 md:inset-x-8 top-[96px] z-40 border border-white/15 p-3 flex flex-col gap-3 lg:hidden text-start"
          >
            <nav className="flex flex-col">
              {NAV_TABS.map((tab) => {
                const Icon = TAB_ICONS[tab.id] ?? House;
                const on = active === tab.id;
                return (
                  <TabLink
                    key={tab.id}
                    tab={tab}
                    active={on}
                    onClick={(e) => {
                      // The menu closes first, then the page glides to the section where the reader can see it (owner, 2026-12-13).
                      e.preventDefault();
                      setOpen(false);
                      setTimeout(() => navigate(tab.href), 250);
                    }}
                    className={`menu-row flex items-center gap-3 px-3 py-3 text-base transition-colors ${on ? 'text-brand' : 'text-white hover:bg-white/5'}`}
                    icon={
                      <span className={`w-9 h-9 shrink-0 flex items-center justify-center ${on ? 'bg-brand' : 'bg-white/5 text-white/70'}`}>
                        <Icon className="w-4.5 h-4.5" />
                      </span>
                    }
                    trail={<ChevronLeft className="w-4 h-4 ms-auto opacity-40 ltr:rotate-180" />}
                  />
                );
              })}
            </nav>
            {/* Contact from the menu: the same three ways as the contact section, icons side by side (owner, 2026-12-13). */}
            <div className="flex items-center justify-between gap-3 px-3 pt-3 border-t border-white/10">
              <span className="text-sm text-white/70 [font-feature-settings:'ss01']">{kashida(t({ ar: 'تواصل معنا', en: 'Contact us' }))}</span>
              <div className="flex gap-2">
                <a
                  href={LINKS.whatsapp}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={t({ ar: 'واتساب', en: 'WhatsApp' })}
                  className="w-10 h-10 flex items-center justify-center bg-white/5 border border-white/10"
                >
                  <SiWhatsapp size={18} className="text-[#25D366]" />
                </a>
                <a
                  href={`mailto:${LINKS.email}`}
                  aria-label={t({ ar: 'البريد الإلكتروني', en: 'Email' })}
                  className="w-10 h-10 flex items-center justify-center bg-white/5 border border-white/10"
                >
                  <Mail size={18} className="text-brand" />
                </a>
                <a
                  href={LINKS.facebook}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={t({ ar: 'فيسبوك', en: 'Facebook' })}
                  className="w-10 h-10 flex items-center justify-center bg-white/5 border border-white/10"
                >
                  <SiFacebook size={18} className="text-[#1877F2]" />
                </a>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-3 border-t border-white/10">
              <a href={LINKS.login} className="border border-white/25 text-white py-3 text-center text-sm">
                {t({ ar: 'تسجيل الدخول', en: 'Sign in' })}
              </a>
              <a href={LINKS.signup} className="bg-brand py-3 text-center text-sm">
                {t({ ar: 'افتح متجرك الآن', en: 'Open your store now' })}
              </a>
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </>
  );
}
