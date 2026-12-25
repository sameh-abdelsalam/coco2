import { useCallback, useEffect, useState } from 'react';

/**
 * A step the browser's own back button understands: each move is a history entry on the same
 * address, so going back from payment opens delivery, never the page before the cart. `name` keeps
 * two forms on one page apart.
 */
export function useStepHistory<T extends number>(name: string, initial: T): [T, (next: T) => void] {
  const read = useCallback((): T => window.history.state?.[name] ?? initial, [name, initial]);
  const [step, setStep] = useState<T>(read);

  useEffect(() => {
    const onBack = () => setStep(read());
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, [read]);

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
