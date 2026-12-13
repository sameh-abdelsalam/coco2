import React from 'react';
import { NO_MARKUP, NO_MARKUP_SIGN } from '@/lib/meta-prices';
import coins from '@/assets/pound-coins.png';

/** At the top of the official WhatsApp pages, cut like a coupon (owner 2026-12-10): no amount is added to Meta's price. */
export const NoMarkupBanner: React.FC = () => (
  <div className="flex items-center gap-3 rounded-container border-2 border-dashed border-[var(--c-brand)] bg-[var(--c-brand-soft)] px-3 py-2">
    <img src={coins} alt="" width={80} height={58} className="h-12 w-auto shrink-0" />
    <div className="min-w-0">
      <p className="text-sm font-medium text-[var(--c-brand)]">{NO_MARKUP[0]}</p>
      <p className="text-xs leading-relaxed text-[var(--c-brand)]">
        {NO_MARKUP[1]} <span className="font-medium text-rose-700">{NO_MARKUP[2]}</span> <span className="text-[var(--c-brand)]">{NO_MARKUP_SIGN}</span>
      </p>
    </div>
  </div>
);
