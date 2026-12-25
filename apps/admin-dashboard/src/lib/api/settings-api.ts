import { api, errorMessage } from '@/lib/api/client';
import { settingsStore, type StoreSettings } from '@/lib/settings-store';

/**
 * Store settings on the API (`/admin/settings`): the sections store, tracking,
 * confirmation, orderFlow and waMessages, as the settings page edits them. What the server has not saved yet
 * keeps the dashboard's defaults. Only the owner can save.
 */

type Sections = Pick<StoreSettings, 'store' | 'tracking' | 'confirmation' | 'orderFlow' | 'waMessages' | 'setup'>;

const merge = (server: Partial<Sections>) =>
  settingsStore.update('default', (s) => ({
    ...s,
    store: { ...s.store, ...server.store },
    tracking: { ...s.tracking, ...server.tracking },
    confirmation: { ...s.confirmation, ...server.confirmation },
    orderFlow: { ...s.orderFlow, ...server.orderFlow },
    waMessages: { ...s.waMessages, ...server.waMessages, confirmReminder: { ...s.waMessages.confirmReminder, ...server.waMessages?.confirmReminder } },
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
