import { useEffect, useSyncExternalStore } from 'react';
import { api } from '@/lib/api/client';

/**
 * Whether the koko Pay app (the payment confirmation app on the merchant's phone) is connected:
 * a phone registered to the store, not revoked, and seen by the API in the last 3 minutes (the
 * app checks in every minute). While connected, a wallet transfer is matched automatically by the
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
}

export interface PayGateway {
  connected: boolean;
  devices: PayDevice[];
}

const ONLINE_MS = 3 * 60 * 1000;
let state: PayGateway = { connected: false, devices: [] };
const listeners = new Set<() => void>();
/** Each screen using the hook reads on its own timer: only the latest read may set the state. */
let lastAsked = 0;

async function refresh() {
  const asked = ++lastAsked;
  try {
    const res = await api<{ data: PayDevice[] }>('GET', '/admin/pay-devices');
    if (asked !== lastAsked) return;
    const devices = res.data ?? [];
    const now = Date.now();
    const connected = devices.some((d) => !d.revoked && d.lastSeenAt && now - new Date(d.lastSeenAt).getTime() < ONLINE_MS);
    state = { connected, devices };
    listeners.forEach((l) => l());
  } catch {
    // keep the last known state
  }
}

/** The koko Pay connection; checked again every 30 seconds while a screen uses it. */
export function usePayGateway(): PayGateway {
  useEffect(() => {
    void refresh();
    const t = window.setInterval(() => void refresh(), 30_000);
    return () => window.clearInterval(t);
  }, []);
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}
