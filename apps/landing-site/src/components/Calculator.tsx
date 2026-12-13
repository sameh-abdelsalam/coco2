// Cost calculator under the hero (owner, 2026-12-13): what a merchant pays a year for separate services against one
// CoCo Orders subscription. No competitor is named; when the subscription costs more, it says so.
// CalculatorPopup.tsx shows the same calculator in a floating window.
import { useId, useState } from 'react';
import { ArrowLeft, Check, PackageCheck, Store, type LucideIcon } from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';
import { LINKS } from '../content';
import { kashida, kashidaParts } from '../kashida';
import { useLang, type T } from '../i18n';

// Published prices read on 2026-12-13, in EGP (1 USD = 54.242): change them together with the year shown below.
const USD = 54.242;
/** A store platform: 4 cents on every order (its 100 dollar monthly plan is cheaper only above 2,500, the slider's end). */
const ORDER_FEE = 0.04 * USD;
/** A freelancer's theme on such a platform: the middle of 25 to 50 dollars, the usual project budgets on Mostaql. */
const THEME = 2000;
/** Meta's price of one confirmation message (metachannels/prices.go). */
const META = 0.0036 * USD;
/** The yearly plan (Plans.tsx). */
const OUR_YEAR = 10000;

type ServiceId = 'store' | 'confirm' | 'manage';
const SERVICES: { id: ServiceId; icon: LucideIcon | typeof SiWhatsapp; text: T }[] = [
  { id: 'store', icon: Store, text: { ar: 'متجر إلكتروني', en: 'Online store' } },
  { id: 'confirm', icon: SiWhatsapp, text: { ar: 'تأكيد على واتساب', en: 'WhatsApp confirmation' } },
  { id: 'manage', icon: PackageCheck, text: { ar: 'طلبات ومخزون', en: 'Orders and stock' } },
];

/** One line of a bill, for a whole year; `how` says where the number comes from. */
type Line = { text: T; how: T; year: number };

function separateLines(orders: number, picked: ServiceId[]): Line[] {
  const lines: Line[] = [];
  if (picked.includes('store')) {
    const fee = ORDER_FEE.toFixed(2);
    lines.push(
      { text: { ar: 'عمولة منصة المتجر', en: 'Store platform commission' }, how: { ar: `${fee} ج.م على كل طلب`, en: `${fee} EGP on every order` }, year: orders * ORDER_FEE * 12 },
      { text: { ar: 'مصمم يعمل لك الثيم', en: 'A designer for your theme' }, how: { ar: 'متوسط السعر، مرة واحدة', en: 'Average price, paid once' }, year: THEME },
    );
  }
  if (picked.includes('confirm')) {
    // The cheaper of the two for this merchant: by message, or the monthly plan plus Meta's price.
    const plan = 500 + orders * META;
    lines.push({
      text: { ar: 'أداة تأكيد على واتساب', en: 'A WhatsApp confirmation tool' },
      how: orders <= plan ? { ar: '1 ج.م على كل رسالة', en: '1 EGP a message' } : { ar: '500 ج.م في الشهر، غير رسوم Meta', en: '500 EGP a month, plus Meta' },
      year: Math.min(orders, plan) * 12,
    });
  }
  if (picked.includes('manage')) {
    const month = orders <= 1000 ? 2500 : 5000;
    lines.push({
      text: { ar: 'نظام إدارة طلبات ومخزون', en: 'An order and stock system' },
      how: { ar: `${month.toLocaleString('en-US')} ج.م في الشهر`, en: `${month.toLocaleString('en-US')} EGP a month` },
      year: month * 12,
    });
  }
  return lines;
}

function ourLines(orders: number, picked: ServiceId[]): Line[] {
  const lines: Line[] = [
    {
      text: { ar: 'اشتراك المنصة بكل الخدمات', en: 'Subscription with every service' },
      how: { ar: 'خطة السنة، من غير عمولة على الطلبات', en: 'Yearly plan, no commission on orders' },
      year: OUR_YEAR,
    },
  ];
  if (picked.includes('store')) lines.push({ text: { ar: 'تصميم متجرك', en: 'Your store design' }, how: { ar: 'بالشكل اللي تحبه', en: 'In the style you like' }, year: 0 });
  if (picked.includes('confirm'))
    lines.push({ text: { ar: 'رسائل واتساب', en: 'WhatsApp messages' }, how: { ar: 'بتدفعها لشركة Meta مباشرة', en: 'Paid straight to Meta' }, year: orders * META * 12 });
  return lines;
}

export const total = (lines: Line[]) => lines.reduce((sum, l) => sum + l.year, 0);

/** The visitor's choices and what they cost either way, in EGP a year. */
export function useCalculator() {
  const { t } = useLang();
  const [orders, setOrders] = useState(500);
  const [picked, setPicked] = useState<ServiceId[]>(['store', 'confirm', 'manage']);

  const egp = (n: number) => `${Math.round(n).toLocaleString('en-US')} ${t({ ar: 'ج.م', en: 'EGP' })}`;
  const separate = separateLines(orders, picked);
  const ours = ourLines(orders, picked);
  const saving = total(separate) - total(ours);

  const result = !picked.length
    ? t({ ar: 'اختار خدمة واحدة على الأقل', en: 'Choose at least one service' })
    : saving > 0
      ? t({ ar: `توفر حوالي ${egp(saving)} في السنة`, en: `You save about ${egp(saving)} a year` })
      : t({
          ar: `اشتراكنا أعلى ${egp(-saving)} في السنة، ومعاه كل المميزات`,
          en: `We cost ${egp(-saving)} more a year, with every feature`,
        });

  return { orders, setOrders, picked, setPicked, egp, separate, ours, result };
}

type Calc = ReturnType<typeof useCalculator>;

/** Orders a month and the services needed. */
export function CalculatorQuestions({ calc }: { calc: Calc }) {
  const { t } = useLang();
  const id = useId();
  const { orders, setOrders, picked, setPicked } = calc;
  return (
    <>
      <label htmlFor={id} className="flex items-center justify-between gap-3 text-[#333333]">
        {t({ ar: 'عندك كام طلب في الشهر؟', en: 'Orders a month?' })}
        <output htmlFor={id} className="text-3xl text-[#4ADE80]">
          {orders.toLocaleString('en-US')}
        </output>
      </label>
      <input
        id={id}
        type="range"
        min={50}
        max={2500}
        step={50}
        value={orders}
        onChange={(e) => setOrders(Number(e.target.value))}
        className="w-full h-6 mt-1 accent-brand cursor-pointer"
      />
      <fieldset className="mt-2">
        <legend className="mb-2 text-[#333333]">{t({ ar: 'محتاج إيه لشغلك؟', en: 'What do you need?' })}</legend>
        <div className="grid grid-cols-3 gap-2">
          {SERVICES.map(({ id: service, icon: Icon, text }) => {
            const on = picked.includes(service);
            return (
              <label
                key={service}
                className={`calc-service relative overflow-hidden flex flex-col items-center gap-1 p-2 text-center text-xs leading-tight border cursor-pointer text-[#333333] transition-colors has-focus-visible:ring-2 has-focus-visible:ring-brand ${on ? 'bg-brand/15 border-brand/60' : 'border-[#C8C8C8]'}`}
              >
                <input type="checkbox" className="sr-only" checked={on} onChange={() => setPicked(on ? picked.filter((x) => x !== service) : [...picked, service])} />
                <span className="w-7 h-7 shrink-0 flex items-center justify-center bg-brand/20 text-[#4ADE80]">
                  <Icon className="w-4 h-4" />
                </span>
                <span className="my-auto">{t(text)}</span>
                {on && (
                  <span className="absolute top-0 left-0 w-7 h-7 bg-[#fff] text-[#0f9d58] [clip-path:polygon(0_0,100%_0,0_100%)]">
                    <Check className="absolute top-1 left-1 w-3.5 h-3.5" strokeWidth={3} />
                  </span>
                )}
              </label>
            );
          })}
        </div>
      </fieldset>
    </>
  );
}

/** The saving and the trial button. */
export function CalculatorResult({ calc }: { calc: Calc }) {
  const { t } = useLang();
  return (
    <>
      <p aria-live="polite" className="px-3 py-2 text-center text-balance text-lg leading-snug text-[#4ADE80] bg-black/30 border border-white/10">
        {calc.result}
      </p>
      <a href={LINKS.signup} className="mt-3 py-3 px-4 flex items-center justify-center gap-2 bg-brand text-white hover:bg-brand-dark transition-colors">
        {t({ ar: 'ابدأ التجربة المجانية', en: 'Start the free trial' })} <ArrowLeft className="w-4 h-4 ltr:rotate-180" />
      </a>
    </>
  );
}

export function Calculator() {
  const { t } = useLang();
  const calc = useCalculator();
  const { egp, separate, ours } = calc;

  const bill = (title: string, lines: Line[], green: boolean) => (
    <>
      <div className="flex items-center justify-between gap-3 text-[#333333]">
        <h3>{title}</h3>
        <span className={`text-xl whitespace-nowrap ${green ? 'text-[#4ADE80]' : ''}`}>{egp(total(lines))}</span>
      </div>
      <ul className="mt-3 space-y-2.5 text-sm text-[#555555]">
        {lines.map((l) => (
          <li key={l.text.ar} className="flex justify-between gap-3">
            <span>
              {t(l.text)}
              <span className="block text-xs text-[#737373]">{t(l.how)}</span>
            </span>
            <span className="whitespace-nowrap">{l.year ? egp(l.year) : t({ ar: 'هدية', en: 'Free' })}</span>
          </li>
        ))}
      </ul>
    </>
  );

  return (
    <section id="calculator" className="py-14 sm:py-24 lg:pt-4 lg:pb-12">
      <div className="page-wrap">
        <div className="text-center mb-8 sm:mb-14 lg:mb-2">
          <h2 className="section-title">{kashida(t({ ar: 'احسب هتوفر كام', en: 'See how much you save' }))}</h2>
          <p>
            {kashidaParts(t({ ar: 'حدد عدد طلباتك والخدمات اللي محتاجها، وقارن التكلفة بنفسك', en: 'Set your orders and the services you need, and compare the cost yourself' }))}
          </p>
        </div>

        <div className="mx-auto grid lg:grid-cols-[1.25fr_1fr_1fr] gap-3 sm:gap-6 lg:gap-4">
          <div className="p-5 lg:p-4 bg-white border border-[#C8C8C8]">
            <CalculatorQuestions calc={calc} />
            <div className="mt-4">
              <CalculatorResult calc={calc} />
            </div>
          </div>

          <div className="p-5 lg:p-4 bg-white border border-[#C8C8C8]">{bill(t({ ar: 'كل خدمة لوحدها في السنة', en: 'Separate services, a year' }), separate, false)}</div>
          <div className="p-5 lg:p-4 bg-white border border-brand/60">{bill(t({ ar: 'كل ده مع كوكو أوردرز', en: 'All of it with CoCo Orders' }), ours, true)}</div>
        </div>
        <p className="mt-3 text-center text-balance text-xs text-[#737373]">
          {t({
            ar: 'أرقام تقريبية لأول سنة، من أسعار معلنة لمنصات مشابهة ومصممين في 2026، وعلى رسالة تأكيد واحدة لكل طلب',
            en: 'Approximate figures for the first year, from prices published by similar platforms and designers in 2026, with one confirmation message an order',
          })}
        </p>
      </div>
    </section>
  );
}
