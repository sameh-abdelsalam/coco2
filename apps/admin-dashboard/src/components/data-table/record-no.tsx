import { openPage } from '@/lib/notify';
import { orderPageOf, pageOfNumber, parseNumber } from '@/lib/record-numbers';

/** A number that opens its record looks like a small button (owner, 2026-12-14), not underlined text. */
export const recordChip =
  'motion-micro motion-press rounded-badge border border-[var(--c-brand)]/30 bg-[var(--c-brand-soft)] px-1.5 py-0.5 font-mono text-[var(--c-brand)] hover:bg-[var(--c-brand)] hover:text-[var(--c-on-brand)] cursor-pointer';

/**
 * A record's number in the unified numbering (CU-1001, PR-1001, ...), shown small under its name
 * in tables and previews. Numbers are data, read left to right.
 */
export function RecordNo({ number }: { number?: string }) {
  if (!number) return null;
  const parsed = parseNumber(number);
  const page = parsed ? pageOfNumber(parsed) : null;
  if (!page)
    return (
      <span data-record-no dir="ltr" className="block font-mono font-normal text-[10px] text-[var(--c-muted)] leading-tight">
        {number}
      </span>
    );
  return (
    <button
      type="button"
      data-record-no
      dir="ltr"
      title={`فتح ${number}`}
      onClick={(e) => {
        e.stopPropagation();
        openPage(page);
      }}
      className={`${recordChip} block mx-auto mt-0.5 font-normal text-[10px] leading-tight`}
    >
      {number}
    </button>
  );
}

/**
 * An order number that opens the order (owner, 2026-11-26: every number opens its record). When
 * the order is not loaded it is plain text.
 */
export function OrderLink({ orderNumber, className }: { orderNumber?: string; className?: string }) {
  if (!orderNumber) return null;
  const page = orderPageOf(orderNumber);
  if (!page) return <span className={className}>{orderNumber}</span>;
  return (
    <button
      type="button"
      dir="ltr"
      onClick={(e) => {
        e.stopPropagation();
        openPage(page);
      }}
      title={`فتح الطلب ${orderNumber}`}
      className={`${recordChip} inline-block font-bold ${className ?? ''}`}
    >
      {orderNumber}
    </button>
  );
}
