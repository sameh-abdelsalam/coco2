import React from 'react';
import { CircleDollarSign, Plus, Gift, CalendarDays, Banknote } from 'lucide-react';
import { PRICE_HINTS, useMetaPrices } from '@/lib/meta-prices';
import { formatMoney } from '@/lib/money';
import { Box } from './confirmation-parts';

const link = 'text-[#0F9D58] underline';

/** What Meta charges per message on the official way, by message type, in pounds and dollars. */
export const MetaPricesBox: React.FC = () => {
  const m = useMetaPrices();
  if (!m) return null;
  const rate = m.rate.toLocaleString('en-US', { maximumFractionDigits: 2 });
  const notes: { icon: React.ReactNode; node: React.ReactNode }[] = [
    { icon: <Plus className="w-3.5 h-3.5 shrink-0 mt-0.5" />, node: 'تُضاف ضريبة القيمة المضافة 14%.' },
    { icon: <Gift className="w-3.5 h-3.5 shrink-0 mt-0.5" />, node: 'أول 1000 رد داخل المحادثة في الشهر مجانًا.' },
    {
      icon: <CalendarDays className="w-3.5 h-3.5 shrink-0 mt-0.5" />,
      node: (
        <>
          أسعار Meta بتاريخ {m.pricesDate} ·{' '}
          <a href={m.pricesUrl} target="_blank" rel="noreferrer" className={link}>
            الأسعار الرسمية
          </a>
        </>
      ),
    },
  ];
  if (m.rate > 0)
    notes.push({
      icon: <Banknote className="w-3.5 h-3.5 shrink-0 mt-0.5" />,
      node: (
        <>
          سعر الدولار {rate} ج.م بتاريخ {m.rateDate} ·{' '}
          <a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer" className={link}>
            ExchangeRate-API
          </a>
        </>
      ),
    });

  return (
    <Box
      title="أسعار الرسائل لدى Meta"
      hint="السعر لكل رسالة تصل إلى عميل في مصر، ويُدفع المبلغ إلى Meta مباشرة."
      icon={<CircleDollarSign className="w-4 h-4 text-[#0F9D58] shrink-0 mt-0.5" />}
    >
      <div className="grid grid-cols-2 gap-2">
        {m.prices.map((p) => (
          <div key={p.category} className="rounded-container border border-[#C8C8C8] bg-white p-2.5">
            <p className="text-sm font-bold text-[#333333]">{PRICE_HINTS[p.category].title}</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-[#555555]">{PRICE_HINTS[p.category].hint}</p>
            <p className="mt-1.5">
              <span className="text-base font-bold text-[#333333]">{p.egp ? formatMoney(p.egp) : `${p.usd} دولار`}</span>
              {p.egp > 0 && <span className="ms-1.5 text-[11px] text-[#737373]">{p.usd} دولار</span>}
            </p>
          </div>
        ))}
      </div>
      <ul className="space-y-1 text-[11px] text-[#737373]">
        {notes.map((n, i) => (
          <li key={i} className="flex items-start gap-1.5">
            {n.icon}
            <span className="leading-relaxed">{n.node}</span>
          </li>
        ))}
      </ul>
    </Box>
  );
};
