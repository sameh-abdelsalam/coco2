import { ArrowLeft, Check, Gift, Lock } from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';
import { LINKS } from '../content';
import { PaymentBadgesRow } from './PaymentBadges';

type PlanTier = {
  id: string;
  name: string;
  /** EGP for the whole plan; per month is worked out from months. */
  price: number;
  months: number;
  gift?: string;
  saving?: number;
  locks?: boolean;
  popular?: boolean;
};

/** The three plans (owner 2026-12-10): every feature in each; longer plans add gift months and a locked price. */
const PLAN_TIERS: PlanTier[] = [
  { id: '3m', name: '3 شهور', price: 3900, months: 3 },
  { id: '6m', name: '6 شهور + شهر هدية', price: 7500, months: 7, gift: 'شهر هدية', saving: 1600, locks: true },
  { id: '9m', name: '9 شهور = سنة كاملة', price: 10000, months: 12, gift: '3 شهور هدية', saving: 5600, locks: true, popular: true },
];

/** Every plan has all of these, strongest first. */
const FEATURES = [
  'تصميم المتجر وصفحات الهبوط بالذكاء الاصطناعي',
  'تأكيد الطلبات تلقائيًا على واتساب',
  'رسائل تلقائية تُرجع السلات المتروكة',
  'رد تلقائي على التعليقات وكل الرسائل في مكان واحد',
  'قياس الإعلانات بدقة وتكلفتها اليومية',
  'مطابقة تحويلات المحافظ تلقائيًا عبر CoCo Pay',
  'دومين خاص باسم المتجر',
  'الشحن والبوالص والتحصيل',
  'الأرباح والتقارير أولًا بأول',
  'أكواد الخصم والنشرة البريدية',
  'دعم فني كامل بأعلى مستوى',
];

const egp = (n: number) => n.toLocaleString('en-US');

const PROMISES = ['0% عمولة على الطلبات', 'طلبات ومنتجات وعملاء بلا حدود', 'المتجر ولوحة التحكم ملك لك'];

export function Plans() {
  return (
    <section id="plans" className="py-24 bg-[#F4FBF7] border-t border-[#C8C8C8]">
      <div className="page-wrap">
        <div className="text-center max-w-3xl mx-auto mb-10">
          <h2 className="text-3xl md:text-5xl mb-4 text-[#333333]">
            الخطط <span className="text-brand">والأسعار</span>
          </h2>
          <p className="text-[#555555] text-lg leading-relaxed">كل الباقات بكل المميزات. الفرق في المدة فقط: الأطول أوفر وفيها شهور هدية.</p>
        </div>

        <div className="max-w-4xl mx-auto mb-6 flex items-center justify-center gap-2 bg-brand text-white px-4 py-3 text-center">
          <Gift className="w-5 h-5 shrink-0" />
          <span>جرّب مجانًا 7 أيام بكل المميزات، بدون دفع.</span>
        </div>
        <div className="max-w-4xl mx-auto mb-12 flex flex-wrap justify-center gap-x-8 gap-y-2 text-[#333333]">
          {PROMISES.map((t) => (
            <span key={t} className="flex items-center gap-2">
              <Check className="w-4 h-4 text-brand" />
              {t}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-16">
          {PLAN_TIERS.map((tier) => (
            <div
              key={tier.id}
              className={`bg-white border relative p-8 md:p-10 flex flex-col justify-between transition-all ${
                tier.popular ? 'border-brand shadow-md ring-2 ring-brand/20' : 'border-[#C8C8C8] shadow-sm hover:border-brand/60'
              }`}
            >
              {tier.popular && <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-brand text-white text-xs px-4 py-1 tracking-wide">الأكثر اختيارًا</div>}

              <div>
                <h3 className="text-2xl text-[#333333] mb-4">{tier.name}</h3>
                <div className="flex items-baseline gap-1">
                  <span className="text-4xl md:text-5xl text-[#333333]">{egp(Math.round(tier.price / tier.months))}</span>
                  <span className="text-base text-[#555555]">ج.م / شهر</span>
                </div>
                <p className="text-sm text-[#555555] mt-2">الإجمالي {egp(tier.price)} ج.م</p>
                <div className="pb-6 mb-6 border-b border-[#C8C8C8]/60 mt-3 space-y-1.5 text-sm text-brand-dark min-h-[72px]">
                  {tier.saving && <p className="font-medium">توفير {egp(tier.saving)} ج.م</p>}
                  {tier.gift && (
                    <p className="flex items-center gap-1.5">
                      <Gift className="w-4 h-4" /> {tier.gift}
                    </p>
                  )}
                  {tier.locks && (
                    <p className="flex items-center gap-1.5">
                      <Lock className="w-4 h-4" /> سعر ثابت عند التجديد
                    </p>
                  )}
                </div>

                <ul className="space-y-3.5 mb-8 text-sm text-[#555555]">
                  {FEATURES.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5 leading-relaxed">
                      <div className="w-5 h-5 rounded-full bg-brand-soft text-brand-dark flex items-center justify-center shrink-0 mt-0.5">
                        <Check className="w-3.5 h-3.5" />
                      </div>
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <a
                href={LINKS.signup}
                className={`w-full py-3.5 px-4 text-center flex items-center justify-center gap-2 transition-colors ${
                  tier.popular ? 'bg-brand text-white hover:bg-brand-dark' : 'bg-[#F4FBF7] text-brand-dark border border-brand/40 hover:bg-brand-soft'
                }`}
              >
                ابدأ التجربة المجانية <ArrowLeft className="w-4 h-4" />
              </a>
            </div>
          ))}
        </div>

        <div className="max-w-4xl mx-auto bg-white border border-[#C8C8C8] p-6 md:p-8 space-y-6 shadow-sm text-center">
          <div>
            <PaymentBadgesRow />
          </div>

          <div className="pt-2 flex flex-wrap justify-center gap-4">
            <a href={LINKS.whatsapp} target="_blank" rel="noreferrer" className="text-xs text-[#555555] hover:text-brand-dark flex items-center gap-1.5 transition-colors">
              <SiWhatsapp className="w-4 h-4 text-[#25D366]" /> هل لديك استفسار عن الخطط والاشتراكات؟ تواصل معنا
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
