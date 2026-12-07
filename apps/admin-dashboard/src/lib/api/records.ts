import { api, errorMessage, withSharedApproval } from '@/lib/api/client';
import type { Collection } from '@/lib/collection';
import { notify } from '@/lib/notify';

/**
 * Saving the simple modules (categories, products, customers, discount codes, damaged goods).
 * Each write goes to the server and its answer replaces the copy in the store. Every function
 * returns the error message to show, or undefined when it succeeded, like the order steps in
 * `order-flow/steps.ts`.
 */

type Result = string | undefined;

/** Shows a failed write (only the API can refuse one); does nothing when it succeeded. */
export const reportFailure = (error: Result) => {
  if (error) notify.error('تعذّر حفظ التغيير', { description: error });
};

export interface RemoteResource<T extends { id: string }> {
  store: Collection<T>;
  /** Path under /admin, for example `/categories`. */
  path: string;
}

/** Puts the server's copy of a record into its store (added at the top when new). */
export function putRecord<T extends { id: string }>(store: Collection<T>, item: T) {
  if (store.get(item.id)) store.update(item.id, () => item);
  else store.add(item);
}

/** Puts many records read from the server into a cache with one change (new ones at the top). */
export function putRecords<T extends { id: string }>(store: Collection<T>, list: T[]) {
  const byId = new Map(list.map((x) => [x.id, x]));
  store.set((prev) => {
    const known = new Set(prev.map((x) => x.id));
    return [...list.filter((x) => !known.has(x.id)), ...prev.map((x) => byId.get(x.id) ?? x)];
  });
}

/** A list page as the server answers it: the records, the total and the tab counters. */
export interface RecordsPageAnswer<T> {
  data: T[];
  total: number;
  tabCounts?: Record<string, number>;
}

/**
 * Reads one page of a module's list (`query` is the list's query string) into its store. Returns the
 * server's answer and the page for `useServerPage` (ids in order, total, tab counters).
 */
export async function fetchRecordsPage<T extends { id: string }, A extends RecordsPageAnswer<T>>(r: RemoteResource<T>, query: string) {
  const res = await api<A>('GET', `/admin${r.path}?${query}`);
  putRecords(r.store, res.data ?? []);
  return { ...res, ids: (res.data ?? []).map((x) => x.id), tabCounts: res.tabCounts ?? {} };
}

/** Reads one record from the server into its store (a page opened from a link). */
export async function loadRecord<T extends { id: string }>(r: RemoteResource<T>, id: string) {
  const res = await api<{ data: T }>('GET', `/admin${r.path}/${id}`);
  putRecord(r.store, res.data);
}

/** Loads a module's whole list from the server into its store. */
export async function loadRecords<T extends { id: string }>(r: RemoteResource<T>) {
  const res = await api<{ data: T[] }>('GET', `/admin${r.path}`);
  r.store.set(res.data ?? []);
}

async function attempt(run: () => Promise<void>): Promise<Result> {
  try {
    await run();
    return undefined;
  } catch (e) {
    return errorMessage(e);
  }
}

/** Saves a new record (`existingId` empty) or changes one; the server's answer goes into the store. */
export function saveRecord<T extends { id: string }>(r: RemoteResource<T>, existingId: string | undefined, body: Partial<T>): Promise<Result> {
  return attempt(async () => {
    const res = existingId ? await api<{ data: T }>('PUT', `/admin${r.path}/${existingId}`, body) : await api<{ data: T }>('POST', `/admin${r.path}`, body);
    putRecord(r.store, res.data);
  });
}

/**
 * Deletes records one by one (the server has one delete per record), then from the store. An
 * employee is asked once for the approval (owner's PIN or manager's code) for the whole batch.
 */
export function deleteRecords<T extends { id: string }>(r: RemoteResource<T>, ids: string[]): Promise<Result> {
  return attempt(async () => {
    const deleted: string[] = [];
    try {
      await withSharedApproval(async () => {
        await runFew(ids, async (id) => {
          await api('DELETE', `/admin${r.path}/${id}`);
          deleted.push(id);
        });
      });
    } finally {
      // Exactly what the server deleted leaves the store, also before a failure. The whole list is
      // not read again: customers and carts are paged (a plain read answers page one only, which
      // emptied the rest of their cache), and a failed read reported a done delete as failed.
      if (deleted.length) r.store.remove(deleted);
      // The sidebar and «تحتاج تدخّلك» counters and the open lists read again, so a delete never
      // needs a page reload (third live review, G-7). Imported here to avoid a cycle with sync.ts.
      void import('@/lib/api/sync').then((m) => m.refreshSideData());
    }
  });
}

/** Any other write on one record (toggle, status) that answers with the record. */
export function recordAction<T extends { id: string }>(r: RemoteResource<T>, method: 'POST' | 'PUT', subPath: string, body: unknown): Promise<Result> {
  return attempt(async () => {
    const res = await api<{ data: T }>(method, `/admin${r.path}/${subPath}`, body);
    putRecord(r.store, res.data);
  });
}

/**
 * Runs a request per id, five at a time (audit A78: one after another, 200 deletes took 200 round
 * trips). Stops after the first batch with a failure; that batch is waited out whole, so a request that
 * still succeeds is never missed by the caller.
 */
export async function runFew(ids: string[], one: (id: string) => Promise<unknown>, at = 5) {
  for (let i = 0; i < ids.length; i += at) {
    const failed = (await Promise.allSettled(ids.slice(i, i + at).map(one))).find((r) => r.status === 'rejected');
    if (failed) throw failed.reason;
  }
}
