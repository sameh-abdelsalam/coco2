import { useEffect, useSyncExternalStore } from 'react';
import { api } from '@/lib/api/client';
import { followAreas } from '@/lib/live-areas';

/**
 * The phones running CoCo Pay, the app that reads the wallets' and banks' messages: linked to the store by a
 * code, and seen by the server every 15 minutes, on every transfer and when its setup changes. While one works, a transfer is matched by
 * its exact amount and the last 4 digits the customer writes on the payment page.
 */
export interface PayDevice {
  id: string;
  name: string;
  createdAt: string;
  lastSeenAt: string;
  appVersion: string;
  /** The app may read messages. */
  sms: boolean;
  /** How many senders it reads; 0 means its setup is not finished. */
  senders: number;
  /** Transfers read but not sent yet (no internet on the phone). */
  waiting: number;
}

/** What is left of a phone's setup, every step of it, or undefined once it can read transfers. */
export function setupProblem(d: PayDevice): string | undefined {
  if (!d.sms) return `صلاحية قراءة الرسائل مغلقة على الهاتف. افتح تطبيق كوكو باي واسمح بها${d.senders ? '' : '، ثم اختر جهات الرسائل'}.`;
  if (!d.senders) return 'لم تُختر جهات الرسائل بعد. افتح تطبيق كوكو باي واختر المحافظ والبنوك التي تصلك رسائلها.';
  return undefined;
}

/** What needs the merchant's attention on a phone (empty when all is well). */
export function deviceProblems(d: PayDevice): string[] {
  const setup = setupProblem(d);
  const out = setup ? [setup] : [];
  if (d.waiting > 0) out.push(`${d.waiting} تحويل لم يُرسل بعد لانقطاع الإنترنت عن الهاتف.`);
  return out;
}

export interface PayGateway {
  connected: boolean;
  /** The devices were read at least once (before that, "no phone" is not known). */
  loaded: boolean;
  /** The first read failed; it is tried again when the page opens or a phone reports. */
  failed?: boolean;
  devices: PayDevice[];
  /** A transfer paid an order by itself before: the trial is done. */
  confirmed: boolean;
}

/** The phone reports every 15 minutes; after 20 it is offline. */
const ONLINE_MS = 20 * 60 * 1000;
export const isDeviceOnline = (d: PayDevice, now = Date.now(), withinMs = ONLINE_MS) => now - new Date(d.lastSeenAt).getTime() < withinMs;

/** A phone that can confirm a transfer now: it may read messages, its senders are chosen, and it was seen lately. */
export const deviceCanConfirm = (d: PayDevice, now = Date.now(), withinMs = ONLINE_MS) => d.sms && d.senders > 0 && isDeviceOnline(d, now, withinMs);

let state: PayGateway = { connected: false, loaded: false, devices: [], confirmed: false };
const listeners = new Set<() => void>();
/** Each screen using the hook reads on its own timer: only the latest read may set the state. */
let lastAsked = 0;

/** Says who is online now: a phone silent for ONLINE_MS goes offline without any new read. */
function settle(devices: PayDevice[], confirmed: boolean) {
  state = { connected: devices.some((d) => deviceCanConfirm(d)), loaded: true, devices, confirmed };
  listeners.forEach((l) => l());
}

export async function refreshPayGateway() {
  const asked = ++lastAsked;
  try {
    const res = await api<{ data: PayDevice[]; confirmed: boolean }>('GET', '/admin/pay-devices');
    if (asked === lastAsked) settle(res.data, res.confirmed);
  } catch {
    // Keep the last known state; before the first read, say it failed instead of waiting for ever.
    if (state.loaded) return;
    state = { ...state, failed: true };
    listeners.forEach((l) => l());
  }
}

/**
 * The CoCo Pay phones: read again when one changes (live area pay-devices). A phone that only reports as usual is
 * not announced, so they are also read every 5 minutes, and aged here each minute.
 */
export function usePayGateway(): PayGateway {
  useEffect(() => {
    void refreshPayGateway();
    const off = followAreas(['pay-devices'], () => void refreshPayGateway());
    const age = window.setInterval(() => state.loaded && settle(state.devices, state.confirmed), 60_000);
    const read = window.setInterval(() => void refreshPayGateway(), 5 * 60_000);
    return () => {
      off();
      window.clearInterval(age);
      window.clearInterval(read);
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

/** A code that links one phone, once, within 10 minutes: `link` is what the QR holds, and opens the app on the phone itself. */
export const startPhoneLink = () => api<{ link: string; expiresAt: string }>('POST', '/admin/pay-devices/link');
export const removePayDevice = (id: string) => api<void>('DELETE', `/admin/pay-devices/${id}`);
