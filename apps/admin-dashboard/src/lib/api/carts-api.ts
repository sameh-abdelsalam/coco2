import { ApiError, api, errorMessage, isApiMode } from '@/lib/api/client';
import { recoverySettingsStore, type RecoverySettings } from '@/lib/abandoned-carts-store';

/**
 * The WhatsApp recovery messages setting on the API (`/admin/carts/recovery`). koko-worker sends
 * the messages from it (storefront plan S4). Without the API it stays in `recoverySettingsStore`.
 */

/** Reads the saved setting into `recoverySettingsStore`. */
export async function loadRecoverySettings(): Promise<void> {
  if (!isApiMode) return;
  const res = await api<{ data: Omit<RecoverySettings, 'id'> }>('GET', '/admin/carts/recovery');
  recoverySettingsStore.update('default', { ...res.data, id: 'default' });
}

/** Saves the setting; returns the field errors and message on failure, or null. */
export async function saveRecoverySettings(next: RecoverySettings): Promise<{ message: string; fields: Record<string, string> } | null> {
  if (!isApiMode) {
    recoverySettingsStore.update('default', next);
    return null;
  }
  try {
    const { id: _id, ...body } = next;
    await api('POST', '/admin/carts/recovery', body);
    recoverySettingsStore.update('default', next);
    return null;
  } catch (e) {
    return { message: errorMessage(e), fields: e instanceof ApiError ? e.fields : {} };
  }
}
