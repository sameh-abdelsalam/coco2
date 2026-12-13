// The hero (owner, 2026-12-13 redesign): the promise, three strong features (the cards beside the phone show two
// others, none is said twice, so it stays calm), and an
// iPhone with a real order chat on WhatsApp beside them (HeroMockup). On a computer all of it fits the first screen
// without scrolling, small laptops included (owner, 2026-12-13).
import { ArrowLeft, Clock, ShoppingCart, UserCheck, type LucideIcon } from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';
import { LINKS } from '../content';
import { HeroMockup } from './HeroMockup';
import { kashida } from '../kashida';
import { useLang, type T } from '../i18n';

const STRONGEST: { icon: LucideIcon | typeof SiWhatsapp; text: T; whatsapp?: boolean }[] = [
  { icon: SiWhatsapp, whatsapp: true, text: { ar: 'تأكيد تلقائي على واتساب', en: 'WhatsApp confirmation' } },
  { icon: UserCheck, text: { ar: 'تقييم العميل قبل الشحن', en: 'Customer ratings' } },
  { icon: ShoppingCart, text: { ar: 'استرجاع السلات المتروكة', en: 'Cart recovery' } },
];

export function Hero() {
  const { t } = useLang();
  return (
    <section className="page-wrap pt-5 pb-16 lg:pt-0 lg:-mt-2 lg:pb-10 grid lg:grid-cols-[1fr_1.15fr] gap-10 lg:gap-8 items-center">
      <div className="space-y-6 relative z-10 text-start">
        <h1 className="text-3xl sm:text-4xl xl:text-5xl leading-[1.3] tracking-tight text-[#333333]">
          {t({ ar: 'متجرك جاهز للبيع', en: 'Your store is ready to sell' })} <br />
          <span className="text-brand">{t({ ar: 'وطلباتك بتتأكد تلقائيًا', en: 'orders confirm themselves' })}</span>
        </h1>
        <p className="text-[#555555] leading-relaxed max-w-xl">
          {t({
            ar: 'متجر إلكتروني باسمك، ومعاه كل اللي محتاجه لإدارة شغلك: الطلبات والدفع والشحن والأرباح، من لوحة تحكم واحدة سهلة',
            en: 'An online store under your own name, with everything you need to run it: orders, payment, shipping and profit, from one easy dashboard',
          })}
        </p>
        {/* One line each (owner): side by side from tablets up, under each other on phones where three would not fit. */}
        <ul className="grid sm:grid-cols-3 gap-2 xl:gap-3 max-w-xl">
          {STRONGEST.map(({ icon: Icon, text, whatsapp }) => (
            <li
              key={text.ar}
              className="flex sm:flex-col items-center gap-3 sm:gap-2 p-2 sm:px-1 sm:py-4 whitespace-nowrap text-sm lg:text-xs xl:text-sm text-[#333333] bg-white border border-[#C8C8C8]"
            >
              <span className="w-8 h-8 shrink-0 flex items-center justify-center bg-brand/15 border border-brand/40">
                <Icon className={`w-4 h-4 ${whatsapp ? 'text-[#25D366]' : 'text-[#4ADE80]'}`} />
              </span>
              {kashida(t(text))}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          <a href={LINKS.signup} className="bg-brand text-white px-6 py-3 hover:bg-brand-dark transition-colors flex items-center gap-2">
            {t({ ar: 'افتح متجرك الآن', en: 'Open your store now' })} <ArrowLeft className="w-5 h-5 ltr:rotate-180" />
          </a>
          <a
            href={LINKS.whatsapp}
            target="_blank"
            rel="noreferrer"
            className="bg-white border border-[#A8A8A8] text-[#333333] px-6 py-3 hover:border-brand transition-colors flex items-center gap-2"
          >
            <SiWhatsapp className="w-5 h-5 text-[#25D366]" /> {t({ ar: 'تواصل معنا على واتساب', en: 'Chat on WhatsApp' })}
          </a>
        </div>
        <p className="flex items-center gap-2 text-sm text-[#555555]">
          <Clock className="w-4 h-4 text-brand" /> {t({ ar: '7 أيام تجربة مجانية، و0% عمولة على طلباتك', en: '7 days free, and 0% commission on your orders' })}
        </p>
      </div>
      <HeroMockup />
    </section>
  );
}
