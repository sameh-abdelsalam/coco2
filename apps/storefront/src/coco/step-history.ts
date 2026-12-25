import { useCallback, useEffect, useState } from 'react';

/**
 * A step the browser's own back button understands: each move is a history entry on the same
 * address, so going back from payment opens delivery, never the page before the cart. `name` keeps
 * two forms on one page apart.
 */
export function useStepHistory<T extends number>(name: string, initial: T): [T, (next: T) => void] {
  const [step, setStep] = useState<T>(() => window.history.state?.[name] ?? initial);

  useEffect(() => {
    // The first entry says its step too, so an entry without one is a jump to a #part of the page.
    if (!window.history.state?.[name]) window.history.replaceState({ ...window.history.state, [name]: initial }, '');
    const onBack = () => {
      const at = window.history.state?.[name];
      if (at) setStep(at);
    };
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, [name, initial]);

  const go = useCallback(
    (next: T) => {
      if (next === step) return;
      window.history.pushState({ ...window.history.state, [name]: next }, '');
      setStep(next);
    },
    [name, step],
  );
  return [step, go];
}
