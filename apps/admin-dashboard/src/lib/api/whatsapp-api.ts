import { useSyncExternalStore } from 'react';
import { api, errorMessage } from '@/lib/api/client';

/**
 * The store's WhatsApp number (Settings > تأكيد الطلبات). The API passes these to CoCo Done, the
 * WhatsApp service on the server: link returns a QR text to scan (it changes about every 20 s and
 * lasts up to 50 s, so the screen asks again while it is open) or `linked` once the phone scanned
 * it; status says whether the number is linked and connected now, its number and how many
 * messages wait to be sent.
 */

export interface WhatsAppStatus {
  linked: boolean;
  connected: boolean;
  phone?: string;
  queued: number;
}

const NOT_LINKED: WhatsAppStatus = { linked: false, connected: false, queued: 0 };

let status: WhatsAppStatus = NOT_LINKED;
const listeners = new Set<() => void>();
const setStatus = (next: WhatsAppStatus) => {
  status = next;
  listeners.forEach((l) => l());
};

/** The number's status; re-renders when it changes. */
export const useWhatsApp = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => status,
  );

/** True when messages can be sent now (linked and connected). */
export const whatsappReady = (s: WhatsAppStatus) => s.linked && s.connected;

/** Reads the status again (on page open and while linking). A failed read keeps the last one. */
export async function refreshWhatsApp(): Promise<WhatsAppStatus> {
  try {
    const res = await api<{ data: Partial<WhatsAppStatus> }>('GET', '/admin/whatsapp/status');
    setStatus({ ...NOT_LINKED, ...res.data });
  } catch {
    // CoCo Done unreachable or not the owner: keep showing the last known status.
  }
  return status;
}

/** Starts (or continues) linking: a QR text to draw, or linked when the phone already scanned. */
export async function startWhatsAppLink(): Promise<{ qr?: string; linked?: boolean; error?: string }> {
  try {
    const res = await api<{ data: { qr?: string; linked?: boolean } }>('POST', '/admin/whatsapp/link', {});
    if (res.data.linked) await refreshWhatsApp();
    return res.data;
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

/** Unlinks the number; returns the error message, or undefined when done. */
export async function unlinkWhatsApp(): Promise<string | undefined> {
  try {
    await api('DELETE', '/admin/whatsapp/link');
    setStatus(NOT_LINKED);
    return undefined;
  } catch (e) {
    return errorMessage(e);
  }
}

/** The official (Meta) way of sending confirmations: which official number sends them and its template's review. */
export interface OfficialConfirm {
  channels: { id: string; name: string }[];
  channelId?: string;
  templateStatus?: string;
  templateReason?: string;
  quickLinked: boolean;
}

export const fetchOfficialConfirm = () => api<OfficialConfirm>('GET', '/admin/meta/whatsapp/confirmations');

/** Turns the official way on with one number, or off; returns the error message, or undefined when done. */
export async function setOfficialConfirm(channelId: string | null): Promise<string | undefined> {
  try {
    await (channelId ? api('PUT', '/admin/meta/whatsapp/confirmations', { channelId }) : api('DELETE', '/admin/meta/whatsapp/confirmations'));
    return undefined;
  } catch (e) {
    return errorMessage(e);
  }
}

/** One fixed WhatsApp message on the official number, with Meta's review of it. */
export interface WATemplate {
  key: string;
  /** The message's name (metachannels/templates.go Title). */
  title: string;
  category: string;
  preview: string;
  buttons: string[];
  status: '' | 'APPROVED' | 'PENDING' | 'REJECTED' | 'PAUSED' | 'MISSING';
  reason?: string;
  /** Values the merchant may use in their own wording ({items}: the products line). */
  slots: string[];
  /** The merchant own wording, sent instead of the fixed text once Meta approves it and it is chosen. */
  own?: { body: string; preview: string; status: WATemplate['status']; reason?: string };
}

export const fetchWATemplates = () => api<{ connected: boolean; templates: WATemplate[] }>('GET', '/admin/meta/whatsapp/templates');

/** Sends one message missing on the number to Meta for review; returns the error message, or undefined. */
export async function submitWATemplate(key: string): Promise<string | undefined> {
  try {
    await api('POST', `/admin/meta/whatsapp/templates?key=${encodeURIComponent(key)}`);
    return undefined;
  } catch (e) {
    return errorMessage(e);
  }
}

/** Sends the merchant own wording of a message to Meta for review; returns the error message, or undefined. */
export async function saveOwnWATemplate(key: string, body: string): Promise<string | undefined> {
  try {
    await api('PUT', `/admin/meta/whatsapp/templates/${encodeURIComponent(key)}`, { body });
    return undefined;
  } catch (e) {
    return errorMessage(e);
  }
}

/** Deletes the merchant own wording; the message goes back to the fixed text. */
export async function deleteOwnWATemplate(key: string): Promise<string | undefined> {
  try {
    await api('DELETE', `/admin/meta/whatsapp/templates/${encodeURIComponent(key)}`);
    return undefined;
  } catch (e) {
    return errorMessage(e);
  }
}
