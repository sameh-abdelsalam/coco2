import React from 'react';
import { BadgePercent } from 'lucide-react';
import { NO_MARKUP, NO_MARKUP_SIGN } from '@/lib/meta-prices';

/** At the top of the official WhatsApp pages, cut like a coupon (owner 2026-12-10): no amount is added to Meta's price. */
export const NoMarkupBanner: React.FC = () => (
  <div className="flex items-center gap-3 rounded-container border-2 border-dashed border-[#0F9D58] bg-[#EAF7F0] px-4 py-3">
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-icon bg-[#0F9D58] text-white">
      <BadgePercent className="h-5 w-5" />
    </span>
    <div className="space-y-1">
      <p className="text-sm font-medium leading-relaxed text-[#0B5E3B]">{NO_MARKUP[0]}</p>
      <p className="text-sm leading-relaxed text-[#0B5E3B]">{NO_MARKUP[1]}</p>
      <p className="text-xs font-medium text-rose-700">{NO_MARKUP[2]}</p>
      <p className="text-xs text-[#0F9D58]">{NO_MARKUP_SIGN}</p>
    </div>
  </div>
);
