// Header tabs and which one is current: policy pages have their own tabs; on the landing page the
// current tab follows the section in view while scrolling.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import type { T } from './i18n';

export type NavTab = { id: string; label: T; href: string };

export const NAV_TABS: NavTab[] = [
  { id: 'home', label: { ar: 'الرئيسية', en: 'Home' }, href: '/' },
  { id: 'features', label: { ar: 'المميزات', en: 'Features' }, href: '/#features' },
  { id: 'plans', label: { ar: 'الخطط والأسعار', en: 'Plans and pricing' }, href: '/#plans' },
  { id: 'faq', label: { ar: 'الأسئلة الشائعة', en: 'FAQ' }, href: '/#faq' },
  { id: 'contact', label: { ar: 'تواصل معنا', en: 'Contact us' }, href: '/#contact' },
];

const SECTION_IDS = ['features', 'plans', 'faq', 'contact'];
// How far below the top of the window a section must reach to count as the one in view (header height).
const HEADER_OFFSET = 140;

export function useActiveTab(): string {
  const { pathname } = useLocation();
  const [section, setSection] = useState('home');

  useEffect(() => {
    if (pathname === '/privacy' || pathname === '/terms' || pathname === '/refund') return;
    const onScroll = () => {
      let current = 'home';
      for (const id of SECTION_IDS) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= HEADER_OFFSET) current = id;
      }
      setSection(current);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [pathname]);

  if (pathname === '/privacy') return 'privacy';
  if (pathname === '/terms') return 'terms';
  if (pathname === '/refund') return 'refund';
  return section;
}
