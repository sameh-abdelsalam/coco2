import { countWords } from '@/lib/count-words';
import { useEffect, useSyncExternalStore } from 'react';
import { api } from '@/lib/api/client';
import { followAreas } from '@/lib/live-areas';

/**
 * Whether the CoCo Pay app (the payment confirmation app on the merchant's phone) is connected:
 * a phone registered to the store, not revoked, and seen by the API in the last 20 minutes (the
 * app checks in every 15 minutes and on every transfer). While connected, a wallet transfer is matched automatically by the
 * transaction number or by the customer's own number and the exact amount.
 */

export interface PayDevice {
  id: string;
  /** DV-101 in the unified numbering. */
  number?: string;
  name: string;
  userName: string;
  lastSeenAt: string | null;
  revoked: boolean;
  /** The phone's last report (once a minute while the app runs), `{}` before its first one. */
  health?: PayDeviceHealth;
  healthAt?: string | null;
  /** When the phone last saved its setup (SIMs, senders, templates) on the server. */
  setupAt?: string | null;
  /** The store has a transfer that paid an order. */
  confirmed?: boolean;
}

export interface PayDeviceHealth {
  permissions?: Record<string, boolean>;
  serviceRunning?: boolean;
  /** Receipts read but not sent yet (no internet on the phone). */
  waiting?: number;
  /** Messages whose amount and number must be marked in the app. */
  unread?: number;
  /** Receipts the server refused. */
  failed?: number;
  lastReceiptAt?: string | null;
  appVersion?: string;
}

const PERMISSION_LABELS: Record<string, string> = {
  sms: 'قراءة الرسائل',
  phone: 'الهاتف',
  notifications: 'الإشعارات',
  battery: 'العمل في الخلفية دون توفير البطارية',
};

/** What needs the merchant's attention on a phone, from its last report (empty when all is well). */
export function deviceProblems(d: PayDevice): string[] {
  if (d.revoked) return [];
  const h = d.health ?? {};
  const out: string[] = [];
  // Only a phone on the new app version reports; an older one would always look unset.
  if (d.healthAt && !d.setupAt) out.push('لم يكتمل إعداد التطبيق على هذا الهاتف (الشريحة والجهات المرسلة وأشكال الرسائل).');
  for (const [key, label] of Object.entries(PERMISSION_LABELS)) if (h.permissions?.[key] === false) out.push(`صلاحية ${label} مغلقة على الهاتف.`);
  if (h.serviceRunning === false) out.push('قراءة الرسائل متوقفة على الهاتف. افتح التطبيق لتعمل من جديد.');
  if ((h.unread ?? 0) > 0) out.push(`${countWords(h.unread ?? 0, 'message')} تحتاج تحديد المبلغ ورقم العملية في التطبيق.`);
  if ((h.waiting ?? 0) > 0) out.push(`${h.waiting} تحويل لم يُرسل بعد لانقطاع الإنترنت عن الهاتف.`);
  if ((h.failed ?? 0) > 0) out.push(`${h.failed} تحويل لم يُقبل لنقص بياناته.`);
  return out;
}

export interface PayGateway {
  connected: boolean;
  /** The devices were read at least once (before that, "no phone" is not known). */
  loaded: boolean;
  /** The first read failed; it is tried again when the page opens or a phone reports. */
  failed?: boolean;
  devices: PayDevice[];
}

const ONLINE_MS = 20 * 60 * 1000;

/** A phone that can confirm a transfer now: setup finished, seen lately, no closed permission, reader running. */
export const deviceCanConfirm = (d: PayDevice, now = Date.now(), withinMs = ONLINE_MS) =>
  !d.revoked &&
  !!d.setupAt &&
  !!d.lastSeenAt &&
  now - new Date(d.lastSeenAt).getTime() < withinMs &&
  !Object.values(d.health?.permissions ?? {}).includes(false) &&
  d.health?.serviceRunning !== false;
let state: PayGateway = { connected: false, loaded: false, devices: [] };
const listeners = new Set<() => void>();
/** Each screen using the hook reads on its own timer: only the latest read may set the state. */
let lastAsked = 0;

/** Says who is online now: a phone silent for ONLINE_MS goes offline without any new read. */
function settle(devices: PayDevice[]) {
  const now = Date.now();
  const connected = devices.some((d) => deviceCanConfirm(d, now));
  state = { connected, loaded: true, devices };
  listeners.forEach((l) => l());
}

async function refresh() {
  const asked = ++lastAsked;
  try {
    const res = await api<{ data: PayDevice[] }>('GET', '/admin/pay-devices');
    if (asked !== lastAsked) return;
    settle(res.data ?? []);
  } catch {
    // Keep the last known state; before the first read, say it failed instead of waiting for ever.
    if (state.loaded) return;
    state = { ...state, failed: true };
    listeners.forEach((l) => l());
  }
}

/** The CoCo Pay connection: read again when a phone reports (live area pay-devices), aged locally each minute. */
export function usePayGateway(): PayGateway {
  useEffect(() => {
    void refresh();
    const off = followAreas(['pay-devices'], () => void refresh());
    const t = window.setInterval(() => state.loaded && settle(state.devices), 60_000);
    return () => {
      off();
      window.clearInterval(t);
    };
  }, []);
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}
