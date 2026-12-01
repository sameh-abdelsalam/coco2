import { cn } from 'cn';
import { TIER_LABELS, TIER_TONES, rateText, type CustomerRating, type CustomerTier } from '@/lib/customer-tier';

/**
 * The customer's tier as colored text, with no background or frame (owner, 2026-12-02), with "استلم 8 من 10 • 80%" under it (never a bare
 * number). A new customer shows only "عميل جديد", never 0% or 100%. The tier comes from the
 * server (customer_rating); this only draws it.
 */
export function TierBadge({ tier, rating, rate, compact }: { tier?: CustomerTier; rating?: CustomerRating; rate?: number; compact?: boolean }) {
  const t = rating?.tier ?? tier ?? 'new';
  const line = rating ? rateText(rating) : t !== 'new' && rate !== undefined ? `${rate}%` : '';
  return (
    <span className="inline-flex flex-col items-center gap-0.5">
      <span className={cn('text-xs whitespace-nowrap', TIER_TONES[t])}>{TIER_LABELS[t]}</span>
      {line && !compact && <span className="text-[10px] text-[#555555] whitespace-nowrap">{line}</span>}
    </span>
  );
}
