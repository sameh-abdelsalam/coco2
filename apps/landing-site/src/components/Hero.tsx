import { ArrowLeft } from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';
import { LINKS } from '../content';
import { HeroMockup } from './HeroMockup';
import { useLang } from '../i18n';

export function Hero() {
  const { t } = useLang();
  return (
    <section className="page-wrap pt-0 pb-24 grid lg:grid-cols-2 gap-16 items-center">
      <div className="space-y-8 relative z-10 text-start">
        <h1 className="text-4xl md:text-6xl leading-[1.2] lg:leading-[1.15] tracking-tight text-[#333333]">
          {t({ ar: 'متجرك وطلباتك', en: 'Your store and orders' })} <br />
          {t({ ar: 'في', en: 'in' })} <span className="text-brand">{t({ ar: 'مكان واحد', en: 'one place' })}</span>
        </h1>
        <p className="text-[#555555] text-lg leading-relaxed max-w-xl">
          {t({
            ar: 'افتح متجرك على دومينك، والعميل يأكد طلبه بنفسه على واتساب، والتحويلات تتطابق لوحدها، والشحن والمرتجع والحسابات كلها قدامك. ركّز انت في البيع',
            en: 'Open your online store on your own domain and follow every order from purchase to delivery: WhatsApp confirmation, transfer matching, shipping and returns',
          })}
        </p>
        <div className="flex flex-wrap items-center gap-4 pt-2">
          <a href={LINKS.signup} className="bg-brand text-white px-8 py-4 hover:bg-brand-dark transition-colors flex items-center gap-2">
            {t({ ar: 'افتح متجرك الآن', en: 'Open your store now' })} <ArrowLeft className="w-5 h-5 ltr:rotate-180" />
          </a>
          <a
            href={LINKS.whatsapp}
            target="_blank"
            rel="noreferrer"
            className="bg-white border border-[#A8A8A8] text-[#333333] px-8 py-4 hover:border-brand transition-colors flex items-center gap-2"
          >
            <SiWhatsapp className="w-5 h-5 text-[#25D366]" /> {t({ ar: 'كلمنا على واتساب', en: 'Chat on WhatsApp' })}
          </a>
        </div>
      </div>
      <HeroMockup />
    </section>
  );
}
