/** A change signal: screens subscribe, and a write or a live event tells them to read again. */
export interface Signal {
  emit: () => void;
  subscribe: (listener: () => void) => () => void;
}

export function createSignal(): Signal {
  const listeners = new Set<() => void>();
  return {
    emit: () =>
      listeners.forEach((l) => {
        // One broken listener must not stop the others from hearing the change.
        try {
          l();
        } catch {
          /* the listener's own error; the signal still reaches everyone else */
        }
      }),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
