import {
  ArrowLeft,
  BarChart3,
  Check,
  Gift,
  Globe,
  Headphones,
  Infinity as InfinityIcon,
  KeyRound,
  Lock,
  Megaphone,
  MessageCircleMore,
  MessagesSquare,
  Percent,
  PiggyBank,
  ShoppingCart,
  Sparkles,
  TicketPercent,
  Truck,
  Wallet,
} from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';
import { LINKS } from '../content';
import { PaymentBadgesRow } from './PaymentBadges';
import { kashida, kashidaParts } from '../kashida';
import { useLang, type T } from '../i18n';

type PlanTier = {
  id: string;
  name: T;
  /** EGP for the whole plan; per month is worked out from months. */
  price: number;
  months: number;
  gift?: T;
  saving?: number;
  locks?: boolean;
  popular?: boolean;
};

/** The three plans (owner 2026-12-10): every feature in each; longer plans add gift months and a locked price. */
const PLAN_TIERS: PlanTier[] = [
  { id: '3m', name: { ar: '3 شهور', en: '3 months' }, price: 3900, months: 3 },
  { id: '6m', name: { ar: '6 شهور + شهر هدية', en: '6 months + 1 free month' }, price: 7500, months: 7, gift: { ar: 'شهر هدية', en: '1 free month' }, saving: 1600, locks: true },
  {
    id: '9m',
    name: { ar: '9 شهور = سنة كاملة', en: '9 months = a full year' },
    price: 10000,
    months: 12,
    gift: { ar: '3 شهور هدية', en: '3 free months' },
    saving: 5600,
    locks: true,
    popular: true,
  },
];

/** Every plan has all of these, strongest first. */
const FEATURES: { icon: typeof Check; text: T }[] = [
  { icon: Sparkles, text: { ar: 'تصميم المتجر بالذكاء الاصطناعي', en: 'Store design with AI' } },
  { icon: MessageCircleMore, text: { ar: 'تأكيد الطلبات تلقائيًا على واتساب', en: 'Automatic WhatsApp confirmation' } },
  { icon: ShoppingCart, text: { ar: 'رسائل تلقائية لاسترجاع السلات المتروكة', en: 'Automatic abandoned cart messages' } },
  { icon: MessagesSquare, text: { ar: 'كل المحادثات في مكان واحد ورد تلقائي', en: 'One inbox with automatic replies' } },
  { icon: Megaphone, text: { ar: 'متابعة نتائج الإعلانات وتكلفتها اليومية', en: 'Accurate ad tracking and daily ad cost' } },
  { icon: Wallet, text: { ar: 'مطابقة التحويلات تلقائيًا مع كوكو باي', en: 'Transfers matched with CoCo Pay' } },
  { icon: Globe, text: { ar: 'دومين خاص باسم المتجر', en: 'Your own domain in the store name' } },
  { icon: Truck, text: { ar: 'الشحن والبوالص ومتابعة التحصيل', en: 'Shipping, waybills and collection' } },
  { icon: BarChart3, text: { ar: 'الأرباح والتقارير لحظة بلحظة', en: 'Profit and reports as they happen' } },
  { icon: TicketPercent, text: { ar: 'أكواد الخصم والنشرة البريدية', en: 'Discount codes and newsletter' } },
  { icon: Headphones, text: { ar: 'دعم فني يساعدك خطوة بخطوة', en: 'Full top-level support' } },
];

const egp = (n: number) => n.toLocaleString('en-US');

const PROMISES = [
  { icon: Percent, text: { ar: '0% عمولة على الطلبات', en: '0% commission on orders' } },
  { icon: InfinityIcon, text: { ar: 'طلبات ومنتجات وعملاء بلا حدود', en: 'Unlimited orders, products and customers' } },
  { icon: KeyRound, text: { ar: 'متجرك وبيانات عملائك ملك ليك', en: 'Your store and customer data are yours' } },
];

export function Plans() {
  const { t } = useLang();
  return (
    <section id="plans" className="py-14 sm:py-24 bg-[#F4FBF7] border-t border-[#C8C8C8]">
      <div className="page-wrap">
        <div className="text-center max-w-3xl mx-auto mb-10">
          <h2 className="section-title text-3xl md:text-5xl mb-4 text-[#333333]">
            {kashida(t({ ar: 'الخطط', en: 'Plans' }))} <span className="text-brand">{t({ ar: 'والأسعار', en: 'and pricing' })}</span>
          </h2>
          <p className="text-[#555555] text-lg leading-relaxed">
            {kashidaParts(
              t({
                ar: 'كل الباقات فيها نفس المميزات، والفرق في المدة. كل ما المدة تزيد، توفيرك يزيد وتاخد شهور هدية',
                en: 'Every plan has every feature. Only the length differs: longer saves more and adds free months',
              }),
            )}
          </p>
        </div>

        <div className="max-w-4xl mx-auto mb-6 sm:mb-12 p-4 sm:p-6 md:p-7 bg-gradient-to-l from-brand to-brand-dark border border-brand/60 shadow-[0_18px_44px_-16px_rgb(15_157_88/0.6)]">
          <div className="flex flex-col md:flex-row items-center justify-center gap-3 sm:gap-4 text-center md:text-start mb-4 sm:mb-6">
            <span className="w-12 h-12 shrink-0 flex items-center justify-center bg-white/15 border border-white/25 text-white">
              <Gift className="w-6 h-6" />
            </span>
            <p className="text-base sm:text-xl text-white">{t({ ar: 'جرب المنصة 7 أيام مجانًا، من غير أي رسوم', en: 'Try the platform free for 7 days, no payment' })}</p>
          </div>
          <div className="grid sm:grid-cols-3 gap-2 sm:gap-3">
            {PROMISES.map(({ icon: Icon, text }) => (
              <div key={text.ar} className="flex items-center justify-center gap-2 px-3 py-2 sm:py-3 bg-black/20 border border-white/15 text-sm text-white">
                <Icon className="w-4 h-4 shrink-0 text-[#4ADE80]" />
                {t(text)}
              </div>
            ))}
          </div>
        </div>

        <div className="phone-row sm:grid md:grid-cols-3 sm:gap-6 items-stretch mb-6 sm:mb-8">
          {PLAN_TIERS.map((tier) => {
            const pop = !!tier.popular;
            // Four lines in every card, so the three look equally full: a longer plan shows its extras, the short one
            // what every plan has.
            const perks = [
              { icon: Check, text: t({ ar: 'كل المميزات', en: 'Every feature' }) },
              tier.saving
                ? { icon: PiggyBank, text: t({ ar: `توفير ${egp(tier.saving)} ج.م`, en: `Save ${egp(tier.saving)} EGP` }) }
                : { icon: InfinityIcon, text: t({ ar: 'طلبات ومنتجات بلا حدود', en: 'Unlimited orders and products' }) },
              tier.gift ? { icon: Gift, text: t(tier.gift) } : { icon: Percent, text: t({ ar: '0% عمولة على الطلبات', en: '0% commission on orders' }) },
              tier.locks
                ? { icon: Lock, text: t({ ar: 'سعر ثابت عند التجديد', en: 'Fixed price on renewal' }) }
                : { icon: Headphones, text: t({ ar: 'دعم فني على واتساب', en: 'Support on WhatsApp' }) },
            ];
            return (
              <div
                key={tier.id}
                className={`relative flex flex-col p-5 sm:p-7 text-start transition-[translate,border-color,box-shadow] duration-700  hover:-translate-y-1 ${
                  pop
                    ? 'bg-gradient-to-b from-brand to-brand-dark border border-brand/60 shadow-[0_24px_60px_-20px_rgb(15_157_88/0.7)]'
                    : 'bg-white border border-[#C8C8C8] shadow-sm hover:border-brand/60 hover:shadow-[0_18px_40px_-12px_rgb(15_157_88/0.45)]'
                }`}
              >
                <div className="flex items-center justify-between gap-3 mb-6">
                  <h3 className={`text-lg ${pop ? 'text-white' : 'text-[#333333]'}`}>{t(tier.name)}</h3>
                  {pop && <span className="shrink-0 bg-white/15 border border-white/30 text-white text-xs px-3 py-1">{t({ ar: 'الأكثر اختيارًا', en: 'Most chosen' })}</span>}
                </div>

                <div className={`p-5 mb-6 text-center ${pop ? 'bg-black/20 border border-white/15' : 'bg-brand-soft border border-brand/20'}`}>
                  <div className="flex items-baseline justify-center gap-1.5">
                    <span className={`text-5xl ${pop ? 'text-white' : 'text-[#333333]'}`}>{egp(Math.round(tier.price / tier.months))}</span>
                    <span className={`text-sm ${pop ? 'text-white/75' : 'text-[#555555]'}`}>{t({ ar: 'ج.م / شهر', en: 'EGP / month' })}</span>
                  </div>
                  <p className={`text-xs mt-2 ${pop ? 'text-white/75' : 'text-[#737373]'}`}>{t({ ar: `الإجمالي ${egp(tier.price)} ج.م`, en: `Total ${egp(tier.price)} EGP` })}</p>
                </div>

                <ul className="space-y-3 mb-7">
                  {perks.map(({ icon: Icon, text }) => (
                    <li key={text} className={`flex items-center gap-3 text-sm ${pop ? 'text-white' : 'text-[#333333]'}`}>
                      <span className={`w-8 h-8 shrink-0 flex items-center justify-center ${pop ? 'bg-white/15 text-white' : 'bg-brand-soft text-brand'}`}>
                        <Icon className="w-4 h-4" />
                      </span>
                      {text}
                    </li>
                  ))}
                </ul>

                <a
                  href={LINKS.signup}
                  className={`mt-auto w-full py-3.5 px-4 flex items-center justify-center gap-2 transition-colors ${
                    pop ? 'bg-black/30 border border-white/30 text-white hover:bg-black/45' : 'bg-brand text-white hover:bg-brand-dark'
                  }`}
                >
                  {t({ ar: 'ابدأ التجربة المجانية', en: 'Start the free trial' })} <ArrowLeft className="w-4 h-4 ltr:rotate-180" />
                </a>
              </div>
            );
          })}
        </div>

        {/* The features are the same in every plan, so they are listed once. Phones show a plain
            list, a line for each with one tick: three columns of the same ticks say nothing more. */}
        <div className="max-sm:mt-6 mb-10 sm:mb-16 bg-white border border-[#C8C8C8] shadow-sm p-4 sm:p-6 md:p-8">
          <div className="flex items-center gap-4 mb-4 sm:mb-8">
            {/* A long green line on each side sets the title apart (drawn, not tatweel characters). */}
            <span className="h-0.5 flex-1 bg-gradient-to-l from-brand to-transparent" aria-hidden />
            <h3 className="text-2xl text-brand">{t({ ar: 'كل خطة تشمل', en: 'Every plan includes' })}</h3>
            <span className="h-0.5 flex-1 bg-gradient-to-r from-brand to-transparent" aria-hidden />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full table-auto text-sm border-separate border-spacing-2 max-sm:block">
              <thead className="max-sm:hidden">
                <tr>
                  <th className="py-4 px-4 text-center text-[#333333] bg-brand-soft border border-brand/30">{t({ ar: 'الميزة', en: 'Feature' })}</th>
                  {PLAN_TIERS.map((tier) => (
                    <th
                      key={tier.id}
                      className={`py-4 px-4 text-center whitespace-nowrap border border-brand/30 ${tier.popular ? 'bg-brand text-white' : 'bg-brand-soft text-[#333333]'}`}
                    >
                      {t(tier.name)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="plan-features max-sm:block">
                {FEATURES.map(({ icon: Icon, text: feature }) => (
                  <tr key={feature.ar} className="max-sm:flex max-sm:items-center max-sm:gap-3 max-sm:py-2.5 transition-colors duration-300 hover:bg-white/[0.04]">
                    <td className="max-sm:flex-1 max-sm:border-0 max-sm:bg-transparent sm:py-3.5 sm:px-4 text-center text-[#555555] border border-[#C8C8C8] bg-white/[0.03]">
                      <span className="flex items-center sm:justify-center gap-3 max-sm:text-start">
                        <Icon className="w-4 h-4 shrink-0 text-brand" />
                        {t(feature)}
                      </span>
                    </td>
                    {PLAN_TIERS.map((tier) => (
                      <td
                        key={tier.id}
                        className={`sm:py-3.5 sm:px-4 max-sm:border-0 max-sm:bg-transparent border ${tier.popular ? '' : 'max-sm:hidden'} ${tier.popular ? 'bg-brand/10 border-brand/30' : 'bg-white/[0.03] border-[#C8C8C8]'}`}
                      >
                        <span className="mx-auto w-6 h-6 flex items-center justify-center bg-brand/20 border border-brand/40 text-[#4ADE80]">
                          <Check className="w-3.5 h-3.5" aria-label={t({ ar: 'مشمول', en: 'Included' })} />
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="text-center">
          <div className="flex items-center justify-center gap-3 mb-6">
            <p className="text-lg text-balance text-[#333333]">{kashida(t({ ar: 'مدفوعات آمنة 100% عبر إيزي كاش', en: '100% secure payments through EasyKash' }))}</p>
          </div>
          {/* Full window width, out of the page margins. */}
          <div className="mx-[calc(50%-50vw)]">
            <PaymentBadgesRow />
          </div>
          <a
            href={LINKS.whatsapp}
            target="_blank"
            rel="noreferrer"
            className="mt-7 inline-flex items-center gap-2 px-5 py-3 border border-[#C8C8C8] text-sm text-[#333333] hover:border-brand transition-colors"
          >
            <SiWhatsapp className="w-4 h-4 text-[#25D366]" /> {t({ ar: 'عندك سؤال عن الباقات؟ تواصل معنا على واتساب', en: 'A question about plans and subscriptions? Contact us' })}
          </a>
        </div>
      </div>
    </section>
  );
}
