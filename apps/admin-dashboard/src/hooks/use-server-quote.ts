import { useEffect, useRef, useState } from 'react';

/** Wait after the last change on the page before asking the server again. */
const DELAY_MS = 250;

/**
 * The server's answer for what is on screen (an order's price, a return case's money), asked again
 * a moment after each change; the page computes none of it (plan PLAN_server_calculations). The
 * last answer stays on screen while the next one loads, so totals never flash empty, and an answer
 * to an older question is dropped. `null` until the first answer, or when `req` is null.
 */
export function useServerQuote<Req, Res>(ask: (req: Req, signal: AbortSignal) => Promise<Res>, req: Req | null) {
  const [answer, setAnswer] = useState<Res | null>(null);
  const [failed, setFailed] = useState(false);
  const key = req === null ? '' : JSON.stringify(req);
  const latest = useRef(0);
  const askRef = useRef(ask);
  askRef.current = ask;

  useEffect(() => {
    if (!key) return;
    const ticket = ++latest.current;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      askRef
        .current(JSON.parse(key) as Req, ctrl.signal)
        .then((res) => {
          if (ticket !== latest.current) return;
          setAnswer(res);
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

  return { answer, failed };
}
