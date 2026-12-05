import React from 'react';
import { CircleDollarSign } from 'lucide-react';
import { META_PRICES, META_PRICES_DATE, META_PRICES_URL } from '@/lib/meta-prices';
import { Box } from './confirmation-parts';

/** What Meta charges per message on the official way, by message type. */
export const MetaPricesBox: React.FC = () => (
  <Box title="سعر الرسائل لدى Meta" icon={<CircleDollarSign className="w-4 h-4 text-[#0F9D58] shrink-0 mt-0.5" />}>
    <div className="space-y-2">
      {META_PRICES.map((p) => (
        <div key={p.title} className="flex items-start justify-between gap-3 text-xs">
          <span>
            <span className="block font-bold text-[#333333]">{p.title}</span>
            <span className="block text-[#555555]">{p.hint}</span>
          </span>
          <span dir="ltr" className="shrink-0 font-bold text-[#333333]">
            {p.price}
          </span>
        </div>
      ))}
      <p className="text-[11px] text-[#737373]">
        السعر لكل رسالة تصل للعميل في مصر، وتضاف إليه ضريبة القيمة المضافة 14%. يُدفع المبلغ إلى Meta مباشرة من حساب واتساب للأعمال، وليس إلى CoCo Orders. آخر تحديث{' '}
        {META_PRICES_DATE}،{' '}
        <a href={META_PRICES_URL} target="_blank" rel="noreferrer" className="text-[#0F9D58] underline">
          الأسعار الرسمية لدى Meta
        </a>
        .
      </p>
    </div>
  </Box>
);
