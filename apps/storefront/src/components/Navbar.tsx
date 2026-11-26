import React, { useState, useEffect } from 'react';
import { Menu, X, ShoppingBag, Home, Flame, LayoutGrid, Info, PhoneCall } from 'lucide-react';
import { getLiveStoreSettings, fetchLiveStoreSettings } from '../services/settingsService';

interface NavbarProps {
  onOpenWallet: () => void;
  onOpenCart?: () => void;
  onOpenCategories?: () => void;
  connectedAccount: string | null;
  onOpenFontShowcase?: () => void;
  onNavigateHome?: () => void;
}

const NavbarComponent: React.FC<NavbarProps> = ({ 
  onOpenWallet, 
  onOpenCart,
  onOpenCategories,
  connectedAccount,
  onNavigateHome,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState<string>('hero');
  const [storeSettings, setStoreSettings] = useState(getLiveStoreSettings());

  useEffect(() => {
    const handleSettings = (e: any) => {
      if (e.detail) setStoreSettings(e.detail);
    };
    window.addEventListener('egy_settings_updated', handleSettings);
    fetchLiveStoreSettings().then((s) => {
      if (s) setStoreSettings(s);
    });
    return () => window.removeEventListener('egy_settings_updated', handleSettings);
  }, []);

  // ScrollSpy — accurate section detection using getBoundingClientRect + scrollY
  useEffect(() => {
    let rafId: number | null = null;
    let lastScrolledVal = false;
    let lastActiveSec = 'hero';

    /**
     * Get absolute document position of a section.
     * getBoundingClientRect().top + scrollY is accurate regardless of nesting depth —
     * unlike el.offsetTop which only gives offset from the nearest offsetParent.
     */
    const getSectionTops = (): { id: string; top: number }[] => {
      const sectionIds = ['hero', 'best-sellers', 'categories', 'about', 'contact'];
      return sectionIds
        .map((id) => {
          const el = document.getElementById(id);
          if (!el) return null;
          const rect = el.getBoundingClientRect();
          return { id, top: rect.top + window.scrollY };
        })
        .filter((item): item is { id: string; top: number } => item !== null);
    };

    const handleScroll = () => {
      if (rafId !== null) return;

      rafId = requestAnimationFrame(() => {
        rafId = null;

        const currentScrollY = window.scrollY;

        // Navbar transparency toggle
        const newIsScrolled = currentScrollY > 20;
        if (newIsScrolled !== lastScrolledVal) {
          lastScrolledVal = newIsScrolled;
          setIsScrolled(newIsScrolled);
        }

        // Active section: find the last section whose top ≤ scrollY + threshold
        // Threshold = 40% of viewport height — feels natural for most screen sizes
        const threshold = window.innerHeight * 0.4;
        const scrollPosition = currentScrollY + threshold;
        const sectionTops = getSectionTops();

        for (let i = sectionTops.length - 1; i >= 0; i--) {
          if (scrollPosition >= sectionTops[i].top) {
            const matchedId = sectionTops[i].id;
            if (matchedId !== lastActiveSec) {
              lastActiveSec = matchedId;
              setActiveSection(matchedId);
            }
            break;
          }
        }
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    // Also recalc on resize (viewport changes affect getBoundingClientRect)
    window.addEventListener('resize', handleScroll, { passive: true });
    handleScroll();

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  const handleCartClick = () => {
    if (onOpenCart) {
      onOpenCart();
    } else {
      onOpenWallet();
    }
  };

  const handleSectionClick = (e: React.MouseEvent, sectionId: string) => {
    e.preventDefault();
    setMobileMenuOpen(false);
    
    const isHome = window.location.pathname === '/' || window.location.pathname === '';
    
    if (!isHome && onNavigateHome) {
      onNavigateHome();
      setTimeout(() => {
        const el = document.getElementById(sectionId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
        } else if (sectionId === 'hero') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }, 50);
    } else {
      const el = document.getElementById(sectionId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
      } else if (sectionId === 'hero') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  const navLinks = [
    { id: 'hero', label: 'الرئيسية', href: '#hero', icon: <Home className="w-4 h-4 shrink-0" />, onClick: (e: React.MouseEvent) => handleSectionClick(e, 'hero') },
    { id: 'best-sellers', label: 'الأكثر مبيعاً', href: '#best-sellers', icon: <Flame className="w-4 h-4 shrink-0" />, onClick: (e: React.MouseEvent) => handleSectionClick(e, 'best-sellers') },
    { id: 'categories', label: 'الفئات', href: '#categories', icon: <LayoutGrid className="w-4 h-4 shrink-0" />, onClick: (e: React.MouseEvent) => handleSectionClick(e, 'categories') },
    { id: 'about', label: 'من نحن', href: '#about', icon: <Info className="w-4 h-4 shrink-0" />, onClick: (e: React.MouseEvent) => handleSectionClick(e, 'about') },
    { id: 'contact', label: 'تواصل معنا', href: '#contact', icon: <PhoneCall className="w-4 h-4 shrink-0" />, onClick: (e: React.MouseEvent) => handleSectionClick(e, 'contact') },
  ];

  // Lock body scroll and prevent background touches when mobile menu is open
  useEffect(() => {
    if (mobileMenuOpen) {
      document.body.style.overflow = 'hidden';
      document.body.style.touchAction = 'none';
    } else {
      document.body.style.overflow = '';
      document.body.style.touchAction = '';
    }
    return () => {
      document.body.style.overflow = '';
      document.body.style.touchAction = '';
    };
  }, [mobileMenuOpen]);

  return (
    <>
      {/* Mobile Backdrop Overlay: Closes menu on outside click & blocks background interactions */}
      {mobileMenuOpen && (
        <div
          id="mobile-menu-backdrop"
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm md:hidden pointer-events-auto"
          style={{ transition: 'opacity 200ms ease' }}
          aria-hidden="true"
        />
      )}

      <header
        className="fixed top-2 sm:top-5 inset-x-0 mx-auto z-50 px-2.5 sm:px-6 lg:px-8 w-full sm:w-[min(100%-2rem,1440px)] pointer-events-none"
        style={{ contain: 'layout style' }}
      >
        <nav
          className={`pointer-events-auto w-full rounded-full px-3.5 sm:px-8 py-2.5 sm:py-3.5 flex items-center justify-between border ${
            isScrolled
              ? 'bg-[#141416]/95 backdrop-blur-xl border-white/[0.18] shadow-[0_16px_40px_rgba(0,0,0,0.75)]'
              : 'bg-[#18181a]/90 backdrop-blur-lg border-white/[0.12] shadow-[0_12px_36px_rgba(0,0,0,0.55)]'
          }`}
          style={{ transition: 'background-color 300ms ease, border-color 300ms ease, box-shadow 300ms ease' }}
          aria-label="Main Navigation"
        >
          {/* Brand Logo - Customized Dynamic Store Name */}
          <div className="flex items-center">
            <a 
              href="/" 
              id="brand-logo"
              onClick={(e) => {
                e.preventDefault();
                setMobileMenuOpen(false);
                if (window.location.pathname === '/' || window.location.pathname === '') {
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }
                onNavigateHome?.();
              }}
              className="text-white font-extrabold text-xl md:text-[24px] tracking-tight hover:opacity-90 transition-opacity flex items-center gap-2 cursor-pointer"
            >
              <img src="/images/logo.png" alt="BigBoyz RC Logo" className="w-9 h-9 object-contain rounded-md" />
              <span>{storeSettings.brandName || 'BigBoyz RC'}</span>
            </a>
          </div>

          {/* Center Navigation Links with Active ScrollSpy Highlight */}
          <div className="hidden md:flex items-center gap-1 sm:gap-2 lg:gap-3">
            {navLinks.map((link) => {
              const isActive = activeSection === link.id;

              return (
                <a
                  key={link.id}
                  href={link.href}
                  id={`nav-link-${link.id}`}
                  onClick={link.onClick}
                  className={`px-3.5 py-1.5 rounded-full text-xs md:text-[13px] lg:text-[14px] whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-[#d8f946] text-black font-extrabold shadow-lg shadow-[#d8f946]/25 scale-105'
                      : 'text-neutral-300 hover:text-white hover:bg-white/[0.08] font-medium'
                  }`}
                  style={{ transition: 'background-color 200ms ease, color 200ms ease, transform 200ms ease' }}
                >
                  {link.label}
                </a>
              );
            })}
          </div>

          {/* Right CTA Button: Cart & Fast Payment Page */}
          <div className="hidden md:flex items-center">
            <button
              id="btn-connect-wallet"
              onClick={handleCartClick}
              className="px-5 sm:px-6 py-2 rounded-full border border-[#d8f946]/50 bg-[#d8f946]/10 hover:bg-[#d8f946] text-[#d8f946] hover:text-black text-xs md:text-[13px] font-bold tracking-wide active:scale-95 transition-all cursor-pointer shadow-lg flex items-center gap-2"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>السلة والطلب السريع</span>
            </button>
          </div>

          {/* Mobile Hamburger Toggle */}
          <div className="md:hidden flex items-center gap-2.5">
            <button
              id="mobile-wallet-btn"
              onClick={() => {
                setMobileMenuOpen(false);
                handleCartClick();
              }}
              className="px-3 py-1.5 rounded-full border border-[#d8f946]/50 bg-[#d8f946]/10 text-[#d8f946] text-xs font-bold flex items-center gap-1.5"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>السلة</span>
            </button>

            <button
              id="mobile-menu-toggle"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-1.5 rounded-lg text-neutral-300 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </nav>

        {/* Mobile Drawer Menu with Icons & Borders for each link */}
        {mobileMenuOpen && (
          <div 
          id="mobile-menu-drawer"
            className="pointer-events-auto md:hidden mt-3 mx-2 p-4 sm:p-5 rounded-3xl bg-[#18181a]/95 backdrop-blur-2xl border border-white/15 shadow-[0_20px_50px_rgba(0,0,0,0.8)] space-y-3 animate-in fade-in slide-in-from-top-2 duration-200"
          >
            <div className="flex flex-col gap-2">
              {navLinks.map((link) => {
                const isActive = activeSection === link.id;

                return (
                  <a
                    key={link.id}
                    href={link.href}
                    onClick={(e) => {
                      setMobileMenuOpen(false);
                      link.onClick(e);
                    }}
                    className={`text-sm py-3 px-4 rounded-2xl border transition-all flex items-center gap-3 cursor-pointer ${
                      isActive
                        ? 'bg-[#d8f946] text-black font-extrabold border-[#d8f946] shadow-md shadow-[#d8f946]/20'
                        : 'bg-white/[0.03] text-neutral-200 hover:text-[#d8f946] font-medium border-white/10 hover:border-[#d8f946]/40 hover:bg-white/[0.06]'
                    }`}
                  >
                    <span className={isActive ? 'text-black' : 'text-[#d8f946]'}>
                      {link.icon}
                    </span>
                    <span>{link.label}</span>
                  </a>
                );
              })}
            </div>

            <div className="pt-2.5 border-t border-white/10">
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleCartClick();
                }}
                className="w-full py-3 rounded-2xl bg-[#d8f946] text-black font-extrabold text-sm text-center hover:bg-[#c2e438] transition-colors flex items-center justify-center gap-2 shadow-lg shadow-[#d8f946]/20 border border-[#d8f946]"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>صفحة السلة والطلب السريع</span>
              </button>
            </div>
          </div>
        )}
      </header>
    </>
  );
};

export const Navbar = React.memo(NavbarComponent);
