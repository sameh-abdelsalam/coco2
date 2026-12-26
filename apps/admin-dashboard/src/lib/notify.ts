import { useSyncExternalStore } from 'react';

/**
 * The dashboard's notifications (toasts), shown one at a time at the bottom left by `Toaster`.
 *
 * Smart rules, so the merchant sees what matters without noise:
 * - Each type stays as long as it needs: success 4s, info 5s, warning 6s, errors 8s, loading until updated.
 * - The same `group` (for example "transfer failed") within a few seconds merges into one toast
 *   with a counter instead of stacking copies.
 * - Timers pause while the pointer is over the stack and while the browser tab is hidden.
 * - At most 20 are kept; only the newest is drawn.
 */

export type NotifyType = 'success' | 'error' | 'warning' | 'info' | 'loading';

export interface NotifyAction {
  label: string;
  onClick: () => void;
}

export interface NotifyOptions {
  description?: string;
  action?: NotifyAction;
  /** Milliseconds before it closes on its own; 0 keeps it until closed. Defaults follow the type. */
  duration?: number;
  /** Toasts with the same group merge while one is still shown. */
  group?: string;
  /** Not about a form (the connection, an unexpected failure): shown even while a field shows an error. */
  always?: boolean;
}

export interface Toast extends NotifyOptions {
  id: string;
  type: NotifyType;
  title: string;
  /** How many merged events this toast stands for (group). */
  count: number;
  createdAt: number;
  /** Milliseconds still to wait (timers pause on hover and in hidden tabs). */
  remaining: number;
  /** True while it plays its exit animation. */
  closing?: boolean;
}

const DURATIONS: Record<NotifyType, number> = { success: 4000, info: 5000, warning: 6000, error: 8000, loading: 0 };
const MAX_KEPT = 20;
/** How long the exit animation runs before a toast is removed (matches --motion-overlay-out). */
const EXIT_MS = 140;

let toasts: Toast[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const set = (next: Toast[]) => {
  toasts = next;
  emit();
  syncTicker();
};

let paused = false;
let lastTick = Date.now();
let ticker: number | undefined;
const closeTimers = new Map<string, number>();

/** Counts the timers down; runs only while something can expire. */
function tick() {
  const now = Date.now();
  const elapsed = now - lastTick;
  lastTick = now;
  if (paused || (typeof document !== 'undefined' && document.hidden)) return;
  let changed = false;
  const next = toasts.map((t, i) => {
    // Only the one on screen: those waiting behind it keep their time, so none ends unseen.
    if (i > 0 || t.closing || t.remaining <= 0) return t;
    changed = true;
    return { ...t, remaining: t.remaining - elapsed };
  });
  if (!changed) return;
  toasts = next;
  // `remaining` is bookkeeping, not drawn: only an actual close is worth a re-render.
  next.filter((t) => !t.closing && t.remaining <= 0 && (t.duration ?? DURATIONS[t.type]) > 0).forEach((t) => close(t.id));
  syncTicker();
}

/** The countdown runs only while a toast can expire. */
function syncTicker() {
  if (typeof window === 'undefined') return;
  const needed = !!toasts[0] && !toasts[0].closing && toasts[0].remaining > 0;
  if (needed && ticker === undefined) {
    lastTick = Date.now();
    ticker = window.setInterval(tick, 250);
  } else if (!needed && ticker !== undefined) {
    window.clearInterval(ticker);
    ticker = undefined;
  }
}

let seq = 0;

function add(type: NotifyType, title: string, opts: NotifyOptions = {}): string {
  const duration = opts.duration ?? DURATIONS[type];
  {
    // The same words again never make a second message (owner, 2026-12-26).
    const same = toasts.find((t) => !t.closing && (opts.group ? t.group === opts.group : t.type === type && t.title === title && t.description === opts.description));
    if (same) {
      set(
        toasts.map((t) =>
          t.id === same.id
            ? {
                ...t,
                description: opts.description,
                action: opts.action,
                duration: opts.duration,
                type,
                title,
                count: opts.group ? t.count + 1 : t.count,
                remaining: duration,
                createdAt: Date.now(),
              }
            : t,
        ),
      );
      return same.id;
    }
  }
  const id = `t${Date.now()}_${seq++}`;
  const toast: Toast = { ...opts, id, type, title, count: 1, createdAt: Date.now(), remaining: duration };
  const kept = [toast, ...toasts];
  // A loading toast is never dropped by newer ones: its update would have nowhere to land.
  set([...kept.slice(0, MAX_KEPT), ...kept.slice(MAX_KEPT).filter((t) => t.type === 'loading')]);
  return id;
}

/** Plays the exit animation, then removes the toast. */
function close(id: string) {
  if (!toasts.some((t) => t.id === id && !t.closing)) return;
  set(toasts.map((t) => (t.id === id ? { ...t, closing: true } : t)));
  closeTimers.set(
    id,
    window.setTimeout(() => {
      closeTimers.delete(id);
      set(toasts.filter((t) => t.id !== id));
    }, EXIT_MS),
  );
}

/** Changes a shown toast (for example a loading toast that finished). */
function update(id: string, type: NotifyType, title: string, opts: NotifyOptions = {}) {
  // An update after the exit started cancels the exit: the finished task is shown, not removed.
  const timer = closeTimers.get(id);
  if (timer !== undefined) {
    window.clearTimeout(timer);
    closeTimers.delete(id);
  }
  set(
    toasts.map((t) =>
      t.id === id
        ? {
            ...t,
            description: opts.description,
            action: opts.action,
            duration: opts.duration,
            group: opts.group ?? t.group,
            closing: false,
            type,
            title,
            remaining: opts.duration ?? DURATIONS[type],
          }
        : t,
    ),
  );
}

/**
 * No side toast for a problem the page already shows under its field (owner, 2026-12-13): an error or warning whose
 * form now shows a field error is dropped. Checked after React has drawn that error; the toast is still fading in
 * then, so it never shows.
 */
/** Announced when a form's errors are drawn under their fields (components/common/form.tsx). */
export const FORM_ERRORS_EVENT = 'coco-form-errors';

let acted: Element | null = null;
let formFailedAt = 0;
if (typeof document !== 'undefined') for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, (e) => (acted = e.target as Element), true);

if (typeof window !== 'undefined') window.addEventListener(FORM_ERRORS_EVENT, () => (formFailedAt = Date.now()));

function unlessFieldError(id: string, always?: boolean) {
  if (always) return id;
  // Only the form the user acted in: an unrelated failure elsewhere on the page still shows its toast.
  // The last one pressed, not the focused one: a button disabled while it saves loses the focus.
  const near = acted?.closest?.('form, section, [role="dialog"]');
  window.setTimeout(() => {
    // A form that just announced its errors may show them anywhere on the page: another card, or an earlier step.
    const scope = Date.now() - formFailedAt < 200 ? document : near;
    if (!scope) return;
    const shown = [...scope.querySelectorAll<HTMLElement>('[data-field-error]')].some((el) => el.offsetParent !== null);
    if (shown) set(toasts.filter((t) => t.id !== id));
  }, 0);
  return id;
}

export const notify = {
  success: (title: string, opts?: NotifyOptions) => add('success', title, opts),
  error: (title: string, opts?: NotifyOptions) => unlessFieldError(add('error', title, opts), opts?.always),
  warning: (title: string, opts?: NotifyOptions) => unlessFieldError(add('warning', title, opts), opts?.always),
  info: (title: string, opts?: NotifyOptions) => add('info', title, opts),
  loading: (title: string, opts?: NotifyOptions) => add('loading', title, opts),
  update,
  close,
  /** One toast that follows a task: loading, then success or error. */
  async promise<T>(task: Promise<T>, msgs: { loading: string; success: string | ((v: T) => string); error: string | ((e: unknown) => string) }) {
    const id = add('loading', msgs.loading);
    try {
      const v = await task;
      update(id, 'success', typeof msgs.success === 'function' ? msgs.success(v) : msgs.success);
      return v;
    } catch (e) {
      update(id, 'error', typeof msgs.error === 'function' ? msgs.error(e) : msgs.error);
      throw e;
    }
  },
  /** Called by the toaster while the pointer is over the stack. */
  pause: (on: boolean) => {
    paused = on;
    lastTick = Date.now();
  },
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The current toasts, newest first. */
export const useToasts = () => useSyncExternalStore(subscribe, () => toasts);

/** Opens a dashboard page from a notification action (works outside React components too). */
export const openPage = (path: string) => {
  window.history.pushState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
};
