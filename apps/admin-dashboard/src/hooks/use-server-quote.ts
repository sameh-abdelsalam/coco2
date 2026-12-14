import { useEffect, useRef, useState } from 'react';

/**
 * Wait after the last change on the page before asking the server again. The server answers in a
 * few milliseconds (2026-12-02 measure), so the wait only keeps fast typing from asking for every
 * key; it was 250 ms and the price felt slow to arrive.
 */
const DELAY_MS = 120;

/**
 * The server's answer for what is on screen (an order's price, a return case's money), asked again
 * a moment after each change; the page computes none of it (plan PLAN_server_calculations). The
 * last answer stays on screen while the next one loads, so totals never flash empty, and an answer
 * to an older question is dropped. `null` until the first answer, or when `req` is null.
 * `pending` is true from a change until its answer arrives, so the page can show it is updating.
 */
export function useServerQuote<Req, Res>(ask: (req: Req, signal: AbortSignal) => Promise<Res>, req: Req | null) {
  const [answer, setAnswer] = useState<Res | null>(null);
  const [failed, setFailed] = useState(false);
  const key = req === null ? '' : JSON.stringify(req);
  const [answered, setAnswered] = useState('');
  const latest = useRef(0);
  const askRef = useRef(ask);
  askRef.current = ask;

  useEffect(() => {
    if (!key) {
      latest.current++; // drop any answer still on the way to the last question
      return;
    }
    const ticket = ++latest.current;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      askRef
        .current(JSON.parse(key) as Req, ctrl.signal)
        .then((res) => {
          if (ticket !== latest.current) return;
          setAnswer(res);
          setFailed(false);
          setAnswered(key);
        })
        .catch(() => {
          if (ticket !== latest.current || ctrl.signal.aborted) return;
          setFailed(true);
          setAnswered(key);
        });
    }, DELAY_MS);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [key]);

  // With no question there is no answer: a late answer to the last one must not stay on screen.
  return { answer: key ? answer : null, failed: !!key && failed && answered === key, pending: !!key && key !== answered };
}
