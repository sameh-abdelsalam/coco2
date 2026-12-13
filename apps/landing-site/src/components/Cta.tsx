import { ArrowLeft } from 'lucide-react';
import { LINKS } from '../content';
import { BrandName } from './BrandName';
import { kashida } from '../kashida';
import { useLang } from '../i18n';

export function Cta() {
  const { t } = useLang();
  return (
    <section className="py-32 text-center bg-[#F4FBF7] border-t border-[#C8C8C8]">
      <div className="page-wrap">
        <h2 className="section-title text-4xl md:text-5xl mb-6 text-[#333333]">
          {kashida(t({ ar: 'ابدأ متجرك مع', en: 'Start your store on' }))} <BrandName />
        </h2>
        <p className="text-[#555555] mb-10 text-lg max-w-2xl mx-auto leading-relaxed">
          {kashida(t({ ar: 'اعمل حسابك، ضيف منتجاتك، واستقبل أول طلب النهارده', en: 'Create your account, add your products and receive your first order in your store' }))}
        </p>
        <a href={LINKS.signup} className="bg-brand text-white px-10 py-5 text-lg hover:bg-brand-dark transition-colors inline-flex items-center gap-3">
          {t({ ar: 'افتح متجرك الآن', en: 'Open your store now' })} <ArrowLeft size={22} className="ltr:rotate-180" />
        </a>
      </div>
    </section>
  );
}
