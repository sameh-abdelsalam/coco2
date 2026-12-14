import { useRef, useState } from 'react';
import { notify } from '@/lib/notify';

/**
 * One save button per container, each saving only its own fields (owner, 2026-12-04).
 *
 * A long settings page used to carry a single save at its very end: the merchant changed something
 * at the top and had to travel to the bottom to keep it. Now every container saves itself, where
 * the edit was made.
 *
 * Nothing saves by itself: a save happens only when the merchant presses the button (owner,
 * 2026-12-04). The page keeps two copies of the settings: `saved`, the last answer from the server,
 * and `draft`, what the merchant is editing. A container's save sends `saved` with only that
 * container's own fields taken from `draft`, so an edit left open in another container is neither
 * written by mistake nor lost from the screen.
 */

/** What one container's save row needs; pass it straight to `FormActions`. */
export type Section = {
  dirty: boolean;
  saving: boolean;
  note?: string;
  onSave: () => void;
  onCancel: () => void;
};

/**
 * Takes this container's fields from `from` and lays them over `onto`, returning a new value.
 * It is the one place that says which fields the container owns.
 */
export type Scope<T> = (from: T, onto: T) => T;

/**
 * What a page hands to one of its parts so every container there can save itself: ask for a save
 * row by naming the container and the fields it owns.
 */
export type SectionOf<T> = (id: string, keys: (keyof T)[], validate?: () => boolean) => Section;

export function useSectionSaves<T>(opts: {
  /** The last settings the server answered with. */
  saved: T;
  /** What the merchant is editing now. */
  draft: T;
  setDraft: (next: T) => void;
  /**
   * Sends one whole settings value; answers with an error message, or nothing when it saved.
   * `scope` comes with it so the page can take the server's answer for this container's fields
   * alone, and leave an edit open in another container untouched.
   */
  send: (payload: T, scope: Scope<T>) => Promise<string | undefined>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  // The same guard, read at once: two containers pressed in the same moment both see the old
  // `busy` state, so the state alone would let both saves go out.
  const busyRef = useRef<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  /**
   * One container. `id` tells its spinner and its "saved" line apart from the other containers';
   * `validate` answers with false to stop the save after showing the errors.
   */
  return function section(id: string, scope: Scope<T>, validate?: () => boolean): Section {
    const payload = scope(opts.draft, opts.saved);
    const dirty = JSON.stringify(payload) !== JSON.stringify(opts.saved);
    return {
      dirty,
      saving: busy === id,
      note: done === id && !dirty ? 'تم الحفظ.' : undefined,
      onSave: () => {
        // One save at a time: a press while another container saves sends nothing, and says so
        // instead of looking like a dead button.
        if (busyRef.current) return notify.warning('جارٍ حفظ قسم آخر، انتظر لحظة ثم احفظ هذا القسم.');
        if (validate && !validate()) return;
        busyRef.current = id;
        setBusy(id);
        setDone(null);
        void (async () => {
          try {
            const error = await opts.send(scope(opts.draft, opts.saved), scope);
            if (!error) {
              setDone(id);
              window.setTimeout(() => setDone((d) => (d === id ? null : d)), 2500);
            }
          } catch {
            // A send that throws instead of answering with its error must not leave every
            // container's save button stuck on its spinner; the caller reports the failure.
          } finally {
            busyRef.current = null;
            setBusy(null);
          }
        })();
      },
      onCancel: () => opts.setDraft(scope(opts.saved, opts.draft)),
    };
  };
}
