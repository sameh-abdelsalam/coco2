import { api, errorMessage, isApiMode, withSharedApproval } from '@/lib/api/client';
import type { Collection } from '@/lib/collection';
import { notify } from '@/lib/notify';

/**
 * Saving the simple modules (categories, products, customers, discount codes, damaged goods).
 * On the API each write goes to the server and its answer replaces the local copy in the store;
 * without the API the store is changed directly, as before. Every function returns the error
 * message to show, or undefined when it succeeded, like the order steps in `order-flow/steps.ts`.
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

/**
 * Saves a new record (`existingId` empty) or changes one. `local` is what sample mode does with
 * the store; on the API the server's answer goes into the store instead.
 */
export function saveRecord<T extends { id: string }>(r: RemoteResource<T>, existingId: string | undefined, body: Partial<T>, local: () => void): Promise<Result> {
  if (!isApiMode) {
    local();
    return Promise.resolve(undefined);
  }
  return attempt(async () => {
    const res = existingId ? await api<{ data: T }>('PUT', `/admin${r.path}/${existingId}`, body) : await api<{ data: T }>('POST', `/admin${r.path}`, body);
    putRecord(r.store, res.data);
  });
}

/**
 * Deletes records one by one (the server has one delete per record), then from the store. An
 * employee is asked once for the approval (owner's PIN or manager's code) for the whole batch.
 */
export function deleteRecords<T extends { id: string }>(r: RemoteResource<T>, ids: string[], local: () => void): Promise<Result> {
  if (!isApiMode) {
    local();
    return Promise.resolve(undefined);
  }
  return attempt(async () => {
    try {
      await withSharedApproval(async () => {
        for (const id of ids) await api('DELETE', `/admin${r.path}/${id}`);
      });
    } finally {
      // Whatever was deleted before a failure is gone on the server too.
      await loadRecords(r);
    }
  });
}

/** Any other write on one record (toggle, status) that answers with the record. */
export function recordAction<T extends { id: string }>(r: RemoteResource<T>, method: 'POST' | 'PUT', subPath: string, body: unknown, local: () => void): Promise<Result> {
  if (!isApiMode) {
    local();
    return Promise.resolve(undefined);
  }
  return attempt(async () => {
    const res = await api<{ data: T }>(method, `/admin${r.path}/${subPath}`, body);
    putRecord(r.store, res.data);
  });
}
