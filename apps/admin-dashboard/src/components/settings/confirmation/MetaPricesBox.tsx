import React from 'react';
import { CircleDollarSign } from 'lucide-react';
import { PRICE_HINTS, priceLines, useMetaPrices } from '@/lib/meta-prices';
import { Box } from './confirmation-parts';

/** What Meta charges per message on the official way, by message type, in pounds and dollars. */
export const MetaPricesBox: React.FC = () => {
  const m = useMetaPrices();
  return (
    <Box title="سعر الرسائل لدى Meta" icon={<CircleDollarSign className="w-4 h-4 text-[#0F9D58] shrink-0 mt-0.5" />}>
      <div className="space-y-2">
        {m?.prices.map((p) => (
          <div key={p.category} className="flex items-start justify-between gap-3 text-xs">
            <span>
              <span className="block font-bold text-[#333333]">{PRICE_HINTS[p.category].title}</span>
              <span className="block text-[#555555]">{PRICE_HINTS[p.category].hint}</span>
            </span>
            <span className="shrink-0 font-bold text-[#333333]">
              {priceLines(p).map((l) => (
                <span key={l} className="block">
                  {l}
                </span>
              ))}
            </span>
          </div>
        ))}
        {m && (
          <p className="text-[11px] text-[#737373]">
            السعر لكل رسالة تصل للعميل في مصر، وتضاف إليه ضريبة القيمة المضافة 14%. أول 1000 رد داخل المحادثة في الشهر مجانًا. يُدفع المبلغ إلى Meta مباشرة من حساب واتساب للأعمال،
            وليس إلى CoCo Orders. أسعار Meta بتاريخ {m.pricesDate}
            {m.rate > 0 && ` وسعر الدولار ${m.rate.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م بتاريخ ${m.rateDate}`}،{' '}
            <a href={m.pricesUrl} target="_blank" rel="noreferrer" className="text-[#0F9D58] underline">
              الأسعار الرسمية لدى Meta
            </a>
            {m.rate > 0 && (
              <>
                {' '}
                و
                <a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer" className="text-[#0F9D58] underline">
                  سعر الصرف من ExchangeRate-API
                </a>
              </>
            )}
            .
          </p>
        )}
      </div>
    </Box>
  );
};
