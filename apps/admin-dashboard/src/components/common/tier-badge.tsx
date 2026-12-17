import { cn } from 'cn';
import { Lightbulb } from 'lucide-react';
import {
  PLATFORM_LABELS,
  PLATFORM_TONES,
  useTierTexts,
  TIER_LABELS,
  TIER_TONES,
  platformText,
  rateText,
  type CustomerRating,
  type CustomerTier,
  type PlatformRating,
  type PlatformTier,
} from '@/lib/customer-tier';

/**
 * The customer's tier as colored text, with no background or frame (owner, 2026-12-02), with "استلم 8 من 10 • 80%" under it (never a bare
 * number). A new customer shows only "عميل جديد", never 0% or 100%. The tier comes from the
 * server (customer_rating); this only draws it.
 */
export function TierBadge({ tier, rating, rate, compact }: { tier?: CustomerTier; rating?: CustomerRating; rate?: number; compact?: boolean }) {
  const raw = rating?.tier ?? tier ?? 'new';
  const t = raw in TIER_LABELS ? raw : 'new';
  const line = rating ? rateText(rating) : t !== 'new' && rate !== undefined ? `نسبة الاستلام ${rate}%` : '';
  return (
    <span className="inline-flex flex-col items-center gap-0.5">
      <span className={cn('text-xs whitespace-nowrap', TIER_TONES[t])}>{TIER_LABELS[t]}</span>
      {line && !compact && <span className="text-[10px] text-[var(--c-text-2)] whitespace-nowrap">{line}</span>}
    </span>
  );
}

/** The tier's recommendation as a labeled badge with an icon, then the advice sentence; a warning tone for a risky customer. */
export function RecommendationBadge({ tier }: { tier: CustomerTier }) {
  const tierTexts = useTierTexts();
  const danger = tier === 'risky' || tier === 'critical' || tier === 'blocked';
  return (
    <div className="flex items-start gap-2 text-xs">
      <span className="inline-flex shrink-0 items-center gap-1 rounded-badge border border-[var(--c-line)] bg-[var(--c-surface-2)] px-2 py-0.5 font-medium text-[var(--c-brand)]">
        <Lightbulb className="h-3 w-3" /> التوصية
      </span>
      <span className={cn('pt-0.5 leading-relaxed', danger ? 'text-rose-700' : 'text-[var(--c-text-2)]')}>{tierTexts.advice(tier)}</span>
    </div>
  );
}

/** The platform tier the same way, with its line ("استلم 7 من 9 في 3 متاجر") under it. */
export function PlatformBadge({ rating, tier, compact }: { rating?: PlatformRating; tier?: PlatformTier; compact?: boolean }) {
  const raw = rating?.tier || tier || 'new'; // orders saved before the platform rating carry ''
  const t = raw in PLATFORM_LABELS ? raw : 'new';
  const line = platformText(rating);
  return (
    <span className="inline-flex flex-col items-center gap-0.5">
      <span className={cn('text-xs whitespace-nowrap', PLATFORM_TONES[t])}>{PLATFORM_LABELS[t]}</span>
      {line && !compact && <span className="text-[10px] text-[var(--c-text-2)] whitespace-nowrap">{line}</span>}
    </span>
  );
}
