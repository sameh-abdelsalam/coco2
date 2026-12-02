import { ArrowLeft, Check, ShieldCheck } from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';
import { LINKS } from '../content';
import { PaymentBadgesRow } from './PaymentBadges';

type PlanTier = {
  id: string;
  name: string;
  description: string;
  price: string;
  period: string;
  popular?: boolean;
  features: string[];
  cta: string;
  /** Talks to sales on WhatsApp instead of opening sign-up (the button says so). */
  contact?: boolean;
};

const PLAN_TIERS: PlanTier[] = [
  {
    id: 'starter',
    name: 'الباقة الأساسية',
    description: 'للمتاجر الناشئة والبدء السريع في البيع الإلكتروني وتأكيد الطلبات.',
    price: '290',
    period: 'شهريًا',
    features: [
      'متجر إلكتروني كامل باسم متجرك',
      'حتى 150 طلب شهريًا',
      'تأكيد الطلبات تلقائيًا عبر واتساب',
      'بوالص الشحن وكشف المندوب ورمز QR',
      'حساب مبالغ ومستحقات كل طلب',
      'تفعيل فوري رقمي للحساب',
    ],
    cta: 'ابدأ بالباقة الأساسية',
  },
  {
    id: 'pro',
    name: 'باقة النمو',
    description: 'الخيار الأنسب للمتاجر النشطة الراغبة في أتمتة التحصيلات والإعلانات.',
    price: '590',
    period: 'شهريًا',
    popular: true,
    features: [
      'كل مميزات الباقة الأساسية',
      'طلبات شهرية غير محدودة',
      'مطابقة تحويلات المحافظ تلقائيًا عبر تطبيق koko Pay',
      'تتبع الإعلانات وسيرفر بكسل (Meta, TikTok, Snap, GA4)',
      'استرجاع السلات المتروكة تلقائيًا',
      'حسابات فريق العمل وموافقة المدير برمز OTP',
    ],
    cta: 'اشترك في باقة النمو',
  },
  {
    id: 'enterprise',
    name: 'باقة الشركات',
    description: 'للعلامات التجارية والشركات ذات الحجم الكبير والمتطلبات المتقدمة.',
    price: '990',
    period: 'شهريًا',
    features: [
      'كل مميزات باقة النمو',
      'ربط دومين خاص مخصص (Custom Domain)',
      'أولوية قصوى ودعم فني مخصص على مدار الساعة',
      'تقارير أرباح وتحليلات مالية متقدمة',
      'سعة تخزين صور أعلى ونسخ احتياطي فوري',
      'إدارة متقدمة لشركات الشحن المتعددة والمندوبين',
    ],
    cta: 'تواصل مع المبيعات',
    contact: true,
  },
];

export function Plans() {
  return (
    <section id="plans" className="py-24 bg-[#F4FBF7] border-t border-[#C8C8C8]">
      <div className="page-wrap">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <h2 className="text-3xl md:text-5xl mb-4 text-[#333333]">
            الخطط <span className="text-brand">والأسعار</span>
          </h2>
          <p className="text-[#555555] text-lg leading-relaxed">
            باقات واضحة ومرنة بدون أي رسوم خفية. اختر الباقة المناسبة لحجم متجرك وابدأ فورًا مع ضمان استرداد المبلغ لمدة 14 يومًا.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-16">
          {PLAN_TIERS.map((tier) => (
            <div
              key={tier.id}
              className={`bg-white border relative p-8 md:p-10 flex flex-col justify-between transition-all ${
                tier.popular ? 'border-brand shadow-md ring-2 ring-brand/20' : 'border-[#C8C8C8] shadow-sm hover:border-brand/60'
              }`}
            >
              {tier.popular && <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-brand text-white text-xs px-4 py-1 tracking-wide">الأكثر طلبًا</div>}

              <div>
                <h3 className="text-2xl text-[#333333] mb-2">{tier.name}</h3>
                <p className="text-sm text-[#737373] min-h-[40px] leading-relaxed mb-6">{tier.description}</p>

                <div className="flex items-baseline gap-1 pb-6 mb-6 border-b border-[#C8C8C8]/60">
                  <span className="text-4xl md:text-5xl text-[#333333]">{tier.price}</span>
                  <span className="text-base text-[#555555]">ج.م / {tier.period}</span>
                </div>

                <ul className="space-y-3.5 mb-8 text-sm text-[#555555]">
                  {tier.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5 leading-relaxed">
                      <div className="w-5 h-5 rounded-full bg-brand-soft text-brand-dark flex items-center justify-center shrink-0 mt-0.5">
                        <Check className="w-3.5 h-3.5" />
                      </div>
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <a
                  href={tier.contact ? LINKS.whatsapp : LINKS.signup}
                  target={tier.contact ? '_blank' : undefined}
                  rel={tier.contact ? 'noreferrer' : undefined}
                  className={`w-full py-3.5 px-4 text-center flex items-center justify-center gap-2 transition-colors ${
                    tier.popular ? 'bg-brand text-white hover:bg-brand-dark' : 'bg-[#F4FBF7] text-brand-dark border border-brand/40 hover:bg-brand-soft'
                  }`}
                >
                  {tier.cta} <ArrowLeft className="w-4 h-4" />
                </a>
              </div>
            </div>
          ))}
        </div>

        {/* Guarantee and Payment Methods compliance banner */}
        <div className="max-w-4xl mx-auto bg-white border border-[#C8C8C8] p-6 md:p-8 space-y-6 shadow-sm text-center">
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 text-[#333333]">
            <div className="w-10 h-10 rounded-full bg-brand-soft text-brand flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div className="text-center sm:text-right">
              <h4 className="text-lg">ضمان استرداد المبلغ خلال 14 يومًا</h4>
              <p className="text-sm text-[#555555]">
                إذا لم تكن راضيًا عن الخدمة خلال أول 14 يومًا من اشتراكك، يمكنك طلب استرداد المبلغ بالكامل دون تعقيد وفقًا لقانون حماية المستهلك المصري.
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-[#C8C8C8]/60">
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
