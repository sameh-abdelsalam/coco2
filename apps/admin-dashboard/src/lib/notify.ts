import { useSyncExternalStore } from 'react';

/**
 * The dashboard's notifications (toasts), shown stacked at the bottom left by `Toaster`.
 *
 * Smart rules, so the merchant sees what matters without noise:
 * - Each type stays as long as it needs: success 4s, info 5s, warning 6s, errors 8s, loading until updated.
 * - The same `group` (for example "transfer failed") within a few seconds merges into one toast
 *   with a counter instead of stacking copies.
 * - Timers pause while the pointer is over the stack and while the browser tab is hidden.
 * - At most 20 are kept; only the newest ones are drawn.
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
const EXIT_MS = 160;

let toasts: Toast[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const set = (next: Toast[]) => {
  toasts = next;
  emit();
};

let paused = false;
let lastTick = Date.now();

/** Counts the timers down; runs only while something can expire. */
function tick() {
  const now = Date.now();
  const elapsed = now - lastTick;
  lastTick = now;
  if (paused || (typeof document !== 'undefined' && document.hidden)) return;
  let changed = false;
  const next = toasts.map((t) => {
    if (t.closing || t.remaining <= 0) return t;
    changed = true;
    return { ...t, remaining: t.remaining - elapsed };
  });
  if (!changed) return;
  toasts = next;
  next.filter((t) => !t.closing && t.remaining <= 0 && (t.duration ?? DURATIONS[t.type]) > 0).forEach((t) => close(t.id));
  emit();
}
if (typeof window !== 'undefined') window.setInterval(tick, 250);

let seq = 0;

function add(type: NotifyType, title: string, opts: NotifyOptions = {}): string {
  const duration = opts.duration ?? DURATIONS[type];
  if (opts.group) {
    const same = toasts.find((t) => t.group === opts.group && !t.closing);
    if (same) {
      set(toasts.map((t) => (t.id === same.id ? { ...t, ...opts, type, title, count: t.count + 1, remaining: duration, createdAt: Date.now() } : t)));
      return same.id;
    }
  }
  const id = `t${Date.now()}_${seq++}`;
  const toast: Toast = { ...opts, id, type, title, count: 1, createdAt: Date.now(), remaining: duration };
  set([toast, ...toasts].slice(0, MAX_KEPT));
  return id;
}

/** Plays the exit animation, then removes the toast. */
function close(id: string) {
  if (!toasts.some((t) => t.id === id && !t.closing)) return;
  set(toasts.map((t) => (t.id === id ? { ...t, closing: true } : t)));
  window.setTimeout(() => set(toasts.filter((t) => t.id !== id)), EXIT_MS);
}

/** Changes a shown toast (for example a loading toast that finished). */
function update(id: string, type: NotifyType, title: string, opts: NotifyOptions = {}) {
  set(toasts.map((t) => (t.id === id ? { ...t, ...opts, type, title, remaining: opts.duration ?? DURATIONS[type] } : t)));
}

export const notify = {
  success: (title: string, opts?: NotifyOptions) => add('success', title, opts),
  error: (title: string, opts?: NotifyOptions) => add('error', title, opts),
  warning: (title: string, opts?: NotifyOptions) => add('warning', title, opts),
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
