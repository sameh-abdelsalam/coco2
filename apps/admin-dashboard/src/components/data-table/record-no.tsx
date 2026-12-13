import { openPage } from '@/lib/notify';
import { orderPageOf, pageOfNumber, parseNumber } from '@/lib/record-numbers';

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
      <span dir="ltr" className="block font-mono font-normal text-[10px] text-[var(--c-muted)] leading-tight">
        {number}
      </span>
    );
  return (
    <button
      type="button"
      dir="ltr"
      title={`فتح ${number}`}
      onClick={(e) => {
        e.stopPropagation();
        openPage(page);
      }}
      className="motion-micro block mx-auto font-mono font-normal text-[10px] text-[var(--c-brand)] underline underline-offset-2 leading-tight cursor-pointer"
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
      className={`motion-micro font-mono font-bold text-[var(--c-brand)] underline underline-offset-2 cursor-pointer ${className ?? ''}`}
    >
      {orderNumber}
    </button>
  );
}
