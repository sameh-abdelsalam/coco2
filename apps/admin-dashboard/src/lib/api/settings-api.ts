import { api, errorMessage } from '@/lib/api/client';
import { DEFAULT_SETTINGS, settingsStore, type StoreSettings } from '@/lib/settings-store';

/**
 * Store settings on the API (`/admin/settings`): the sections store, tracking,
 * confirmation, orderFlow and waMessages, as the settings page edits them. What the server has not saved yet
 * keeps the dashboard's defaults. Only the owner can save.
 */

type Sections = Pick<StoreSettings, 'store' | 'tracking' | 'confirmation' | 'orderFlow' | 'waMessages' | 'setup'>;

/**
 * An answered section is laid over the defaults, never over what was here: a value the merchant cleared (the logo,
 * an amount, an hour) is not in the answer, and the old one would come back and be saved again.
 */
export const merge = (server: Partial<Sections>) =>
  settingsStore.update('default', (s) => ({
    ...s,
    store: server.store ? { ...DEFAULT_SETTINGS.store, ...server.store } : s.store,
    tracking: server.tracking ? { ...DEFAULT_SETTINGS.tracking, ...server.tracking } : s.tracking,
    confirmation: server.confirmation ? { ...DEFAULT_SETTINGS.confirmation, ...server.confirmation } : s.confirmation,
    orderFlow: server.orderFlow ? { ...DEFAULT_SETTINGS.orderFlow, ...server.orderFlow } : s.orderFlow,
    waMessages: server.waMessages
      ? { ...server.waMessages, confirmReminder: { ...DEFAULT_SETTINGS.waMessages.confirmReminder, ...server.waMessages.confirmReminder } }
      : s.waMessages,
    setup: { ...s.setup, ...server.setup },
  }));

export async function loadSettings() {
  const res = await api<{ data: Partial<Sections> }>('GET', '/admin/settings');
  merge(res.data);
}

/** Saves the guided setup's own state; returns the error message, or undefined when saved. */
export async function saveSetup(setup: StoreSettings['setup']): Promise<string | undefined> {
  try {
    const res = await api<{ data: Partial<Sections> }>('PUT', '/admin/settings', { setup });
    merge(res.data);
    return undefined;
  } catch (e) {
    return errorMessage(e);
  }
}

/** Saves the settings page; returns the error message, or undefined when saved. */
export async function saveSettings(draft: StoreSettings): Promise<string | undefined> {
  try {
    const { store, tracking, confirmation, orderFlow, waMessages } = draft;
    const res = await api<{ data: Partial<Sections> }>('PUT', '/admin/settings', { store, tracking, confirmation, orderFlow, waMessages });
    merge(res.data);
    return undefined;
  } catch (e) {
    return errorMessage(e);
  }
}
