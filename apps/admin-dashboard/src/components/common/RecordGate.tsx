import { useEffect, useState, type ReactNode } from 'react';

/**
 * Makes sure one record is in its cache before its page renders: the dashboard holds only the
 * records it has read (orders, customers), so a page opened from a link or a reload reads its
 * record from the server first. Renders nothing while reading; after that the page shows the
 * record, or its own "not found" card when the server answered 404.
 */
export function RecordGate({ id, has, load, children }: { id?: string; has: (id: string) => boolean; load: (id: string) => Promise<unknown>; children: ReactNode }) {
  const [readyId, setReadyId] = useState<string | undefined>(() => (!id || has(id) ? id : undefined));

  useEffect(() => {
    if (!id || has(id)) {
      setReadyId(id);
      return;
    }
    let alive = true;
    void load(id)
      .catch(() => undefined)
      .finally(() => alive && setReadyId(id));
    return () => {
      alive = false;
    };
    // `has` and `load` are fixed per record kind.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  return readyId === id ? <>{children}</> : null;
}
