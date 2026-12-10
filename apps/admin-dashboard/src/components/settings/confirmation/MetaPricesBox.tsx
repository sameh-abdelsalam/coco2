import React from 'react';
import { CircleDollarSign } from 'lucide-react';
import { PRICE_HINTS, priceLines, useMetaPrices } from '@/lib/meta-prices';
import { Box } from './confirmation-parts';

const link = 'text-[#0F9D58] underline';

/** What Meta charges per message on the official way, by message type, in pounds and dollars. */
export const MetaPricesBox: React.FC = () => {
  const m = useMetaPrices();
  if (!m) return null;
  const rate = m.rate.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return (
    <Box title="سعر الرسائل لدى Meta" icon={<CircleDollarSign className="w-4 h-4 text-[#0F9D58] shrink-0 mt-0.5" />}>
      <div className="divide-y divide-[#C8C8C8] text-xs">
        {m.prices.map((p) => (
          <div key={p.category} className="flex items-start justify-between gap-3 py-2 first:pt-0">
            <div>
              <p className="font-bold text-[#333333]">{PRICE_HINTS[p.category].title}</p>
              <p className="text-[#555555]">{PRICE_HINTS[p.category].hint}</p>
            </div>
            <div className="shrink-0 text-left font-bold text-[#333333]">
              {priceLines(p).map((l) => (
                <p key={l}>{l}</p>
              ))}
            </div>
          </div>
        ))}
        <ul className="list-disc ps-4 pt-2 space-y-0.5 text-[11px] text-[#737373]">
          <li>السعر لكل رسالة تصل إلى عميل في مصر، وتضاف إليه ضريبة القيمة المضافة 14%.</li>
          <li>أول 1000 رد داخل المحادثة في الشهر مجانًا.</li>
          <li>يُدفع المبلغ إلى Meta مباشرة من حساب واتساب للأعمال.</li>
          <li>
            أسعار Meta بتاريخ {m.pricesDate}:{' '}
            <a href={m.pricesUrl} target="_blank" rel="noreferrer" className={link}>
              الأسعار الرسمية
            </a>
          </li>
          {m.rate > 0 && (
            <li>
              سعر الدولار {rate} ج.م بتاريخ {m.rateDate}:{' '}
              <a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer" className={link}>
                ExchangeRate-API
              </a>
            </li>
          )}
        </ul>
      </div>
    </Box>
  );
};
