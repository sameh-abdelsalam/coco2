import { useEffect, useRef, useState } from 'react';
import { quoteOrder, type OrderQuote, type OrderQuoteRequest } from '@/lib/api/orders-api';

/** Wait after the last change on the page before asking the server again. */
const DELAY_MS = 250;

/**
 * The server's price of the order on the create page, asked again a moment after each change.
 * The last answer stays on screen while the next one loads, so the totals never flash empty; an
 * answer to an older question is dropped. `null` until the first answer (or when not asked).
 */
export function useOrderQuote(req: OrderQuoteRequest | null) {
  const [quote, setQuote] = useState<OrderQuote | null>(null);
  const [failed, setFailed] = useState(false);
  const key = req ? JSON.stringify(req) : '';
  const latest = useRef(0);

  useEffect(() => {
    if (!key) return;
    const ticket = ++latest.current;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      quoteOrder(JSON.parse(key) as OrderQuoteRequest, ctrl.signal)
        .then((q) => {
          if (ticket !== latest.current) return;
          setQuote(q);
          setFailed(false);
        })
        .catch(() => {
          if (ticket === latest.current && !ctrl.signal.aborted) setFailed(true);
        });
    }, DELAY_MS);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [key]);

  return { quote, failed };
}
