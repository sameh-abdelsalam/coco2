// Site footer (owner, 2026-12-13 redesign): one glass panel with a sign-up strip, the brand column with
// contact buttons (icon and name), three link columns, and the copyright line.
import { Link } from 'react-router-dom';
import { ArrowLeft, Mail, Rocket } from 'lucide-react';
import { SiFacebook, SiWhatsapp } from 'react-icons/si';
import { LINKS } from '../content';
import { BrandName } from './BrandName';
import { Logo } from './Logo';
import { useLang, type T } from '../i18n';

type FooterLink = { label: T; to?: string; href?: string };

const COLUMNS: { title: T; links: FooterLink[] }[] = [
  {
    title: { ar: 'المنصة', en: 'Platform' },
    links: [
      { label: { ar: 'المميزات', en: 'Features' }, to: '/#features' },
      { label: { ar: 'الخطط والأسعار', en: 'Plans and pricing' }, to: '/#plans' },
      { label: { ar: 'الأسئلة الشائعة', en: 'FAQ' }, to: '/#faq' },
      { label: { ar: 'تواصل معنا', en: 'Contact us' }, to: '/#contact' },
    ],
  },
  {
    title: { ar: 'الحساب', en: 'Account' },
    links: [
      { label: { ar: 'افتح متجرك', en: 'Open your store' }, href: LINKS.signup },
      { label: { ar: 'تسجيل الدخول', en: 'Sign in' }, href: LINKS.login },
    ],
  },
  {
    title: { ar: 'السياسات والضوابط', en: 'Policies' },
    links: [
      { label: { ar: 'الشروط والأحكام', en: 'Terms and conditions' }, to: '/terms' },
      { label: { ar: 'سياسة الخصوصية', en: 'Privacy policy' }, to: '/privacy' },
      { label: { ar: 'سياسة الاسترجاع والإلغاء', en: 'Refund and cancellation' }, to: '/refund' },
      { label: { ar: 'حذف البيانات', en: 'Data deletion' }, to: '/data-deletion' },
    ],
  },
];

const linkCls = 'inline-flex items-center gap-2 text-white/70 hover:text-white transition-colors';

const SOCIAL = [
  { href: LINKS.whatsapp, title: { ar: 'واتساب', en: 'WhatsApp' }, icon: <SiWhatsapp size={18} className="text-[#25D366]" />, external: true },
  { href: LINKS.facebook, title: { ar: 'فيسبوك', en: 'Facebook' }, icon: <SiFacebook size={18} className="text-[#1877F2]" />, external: true },
  { href: `mailto:${LINKS.email}`, title: { ar: 'البريد الإلكتروني', en: 'Email' }, icon: <Mail size={18} className="text-white" />, external: false },
];

export function Footer() {
  const { t } = useLang();
  return (
    <footer className="relative -mt-[30px] bg-[#1F2A24] overflow-hidden text-start border-t-2 border-x-2 border-brand/70 shadow-[0_-12px_40px_-8px_rgb(15_157_88/0.55)]">
      {/* One layer: the footer background itself, rounded on top (index.css), no panel or side strips. */}
      <div className="px-4 md:px-10 pt-8">
        <div className="group relative overflow-hidden flex flex-col md:flex-row items-center justify-between gap-4 sm:gap-6 p-5 md:p-8 bg-gradient-to-l from-brand to-brand-dark border border-white/15 shadow-[0_24px_60px_-24px_rgb(15_157_88/0.8)]">
          {/* Big faint rocket behind the strip. */}
          <Rocket className="pointer-events-none absolute -left-6 -bottom-10 w-48 h-48 text-white opacity-[0.08] -rotate-12" aria-hidden />
          <div className="relative flex items-center gap-4 text-center md:text-start">
            <span className="hidden sm:flex w-14 h-14 shrink-0 items-center justify-center bg-white/15 border border-white/25 text-white">
              <Rocket className="w-7 h-7" />
            </span>
            <div>
              <p className="text-2xl text-white">{t({ ar: 'ابدأ متجرك اليوم', en: 'Start your store today' })}</p>
              <p className="text-sm text-white/80 mt-1">{t({ ar: 'جرب المنصة 7 أيام مجانًا، من غير أي رسوم', en: 'Try the platform free for 7 days, no payment' })}</p>
            </div>
          </div>
          <a href={LINKS.signup} className="relative shrink-0 inline-flex items-center gap-2 px-7 py-3.5 bg-[#fff] text-[#0b5e3b] shadow-lg hover:shadow-xl transition-shadow">
            {t({ ar: 'افتح متجرك الآن', en: 'Open your store now' })}
            <ArrowLeft className="w-4 h-4 transition-[translate] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-x-1 ltr:rotate-180 ltr:group-hover:translate-x-1" />
          </a>
        </div>
      </div>

      <div className="px-6 md:px-10 py-8 sm:py-12 grid grid-cols-2 lg:grid-cols-5 gap-x-4 gap-y-8 sm:gap-10">
        <div className="col-span-2 md:col-span-1 lg:col-span-2 space-y-5 sm:space-y-6">
          <Link to="/" className="inline-flex" aria-label="CoCo Orders">
            <Logo light />
          </Link>
          <p className="text-white/70 leading-relaxed max-w-sm text-sm">
            {t({
              ar: 'منصة مصرية لأصحاب المتاجر، بتجمع المتجر الإلكتروني والطلبات والدفع والشحن والمرتجعات في مكان واحد',
              en: 'A platform for merchants in Egypt that brings the online store, orders, confirmation, transfers, shipping and returns together in one place',
            })}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            {SOCIAL.map((s) => (
              <a
                key={s.title.ar}
                href={s.href}
                target={s.external ? '_blank' : undefined}
                rel={s.external ? 'noopener noreferrer' : undefined}
                title={t(s.title)}
                className="h-11 px-4 flex items-center gap-2 text-sm text-white/85 bg-white/[0.06] border border-white/10 hover:border-brand/60 hover:bg-white/10 transition-colors"
              >
                {s.icon}
                {t(s.title)}
              </a>
            ))}
          </div>
        </div>

        {COLUMNS.map((col) => (
          <div key={col.title.ar}>
            <h4 className="text-base mb-3 sm:mb-5 text-white flex items-center gap-2">
              <span className="w-1.5 h-5 bg-brand" aria-hidden />
              {t(col.title)}
            </h4>
            <ul className="space-y-3 text-sm">
              {col.links.map((l) => (
                <li key={l.label.ar}>
                  {l.to ? (
                    <Link to={l.to} className={linkCls}>
                      {t(l.label)}
                    </Link>
                  ) : (
                    <a href={l.href} className={linkCls}>
                      {t(l.label)}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="px-6 md:px-10 py-5 border-t border-white/10 flex flex-col md:flex-row items-center justify-between gap-3 text-xs text-white/55">
        <p className="text-center md:text-start">
          © {new Date().getFullYear()} <BrandName light />.{' '}
          {t({ ar: 'جميع الحقوق محفوظة. منصة تابعة لشركة العرفه للتوريدات العمومية ش م م', en: 'All rights reserved. A platform of Al Arafa General Supplies LLC' })}
        </p>
        <p dir="ltr">{LINKS.site}</p>
      </div>
    </footer>
  );
}
