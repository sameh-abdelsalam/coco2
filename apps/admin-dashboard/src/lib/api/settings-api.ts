import { api, errorMessage } from '@/lib/api/client';
import { settingsStore, type StoreSettings } from '@/lib/settings-store';

/**
 * Store settings on the API (`/admin/settings`): the sections store, style, tracking,
 * confirmation and orderFlow, as the settings page edits them. What the server has not saved yet
 * keeps the dashboard's defaults. Only the owner can save.
 */

type Sections = Pick<StoreSettings, 'store' | 'style' | 'tracking' | 'confirmation' | 'orderFlow'>;

const merge = (server: Partial<Sections>) =>
  settingsStore.update('default', (s) => ({
    ...s,
    store: { ...s.store, ...server.store },
    style: { ...s.style, ...server.style },
    tracking: { ...s.tracking, ...server.tracking },
    confirmation: { ...s.confirmation, ...server.confirmation },
    orderFlow: { ...s.orderFlow, ...server.orderFlow },
  }));

export async function loadSettings() {
  const res = await api<{ data: Partial<Sections> }>('GET', '/admin/settings');
  merge(res.data);
}

/** Saves the settings page; returns the error message, or undefined when saved. */
export async function saveSettings(draft: StoreSettings): Promise<string | undefined> {
  try {
    const { store, style, tracking, confirmation, orderFlow } = draft;
    const res = await api<{ data: Partial<Sections> }>('PUT', '/admin/settings', { store, style, tracking, confirmation, orderFlow });
    merge(res.data);
    return undefined;
  } catch (e) {
    return errorMessage(e);
  }
}
