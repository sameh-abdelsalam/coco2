import React from 'react';
import { Info } from 'lucide-react';
import type { PrepaySettings } from '@/lib/integrations-store';
import { prepaySummary } from '@/lib/payment-prepay';

/**
 * A card at the top of a transfer method's page that explains, from the saved settings, what the
 * store's customer sees now. It reads the current form values, so it updates as the merchant edits.
 */
export const PrepaySummaryCard: React.FC<{
  prepay: PrepaySettings;
  discount?: number;
  extraFee?: number;
  maxOrderValue?: number;
}> = ({ prepay, discount, extraFee, maxOrderValue }) => {
  const lines = prepaySummary(prepay, { discount, extraFee, maxOrderValue });
  return (
    <div className="flex items-start gap-2.5 p-3.5 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]">
      <Info className="w-4 h-4 shrink-0 mt-0.5 text-[var(--c-brand)]" />
      <div className="space-y-1.5 text-xs leading-relaxed">
        <p className="font-bold text-[var(--c-brand)]">ماذا يرى عميلك الآن</p>
        {lines.map((line, i) => (
          <p key={i} className="text-[var(--c-text)]">
            {line}
          </p>
        ))}
      </div>
    </div>
  );
};
