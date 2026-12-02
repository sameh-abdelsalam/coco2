import { ApiError, api, errorMessage } from '@/lib/api/client';
import { companyApp, defaultSettingsOf, integrationsStore, isCompany, type Integration, type IntegrationSettings } from '@/lib/integrations-store';

/**
 * Payment and shipping apps on the API (`/admin/integrations`). The app catalog (names, logos,
 * descriptions) stays in `integrationsStore`; the server keeps each app's installed state, on/off,
 * number and settings, which are merged into the catalog here. Shipping companies the merchant
 * added are not in the catalog and are shown from the server's list. Each write returns the error
 * message (and per-field messages), or undefined when saved.
 */

export interface SaveResult {
  error: string;
  fields: Record<string, string>;
}
type Result = string | undefined;

interface ServerApp {
  id: string;
  number?: string;
  kind: 'payment' | 'shipping';
  name: string;
  installed: boolean;
  enabled: boolean;
  settings: IntegrationSettings;
}

/** Loads the store's apps: a catalog app the server does not know is not installed. */
export async function loadIntegrations() {
  const res = await api<{ data: ServerApp[] | null }>('GET', '/admin/integrations');
  const list = res.data ?? [];
  const byId = new Map(list.map((x) => [x.id, x]));
  integrationsStore.set((prev) => {
    const catalog = prev.filter((app) => !app.id.startsWith('co_'));
    const merged = catalog.map((app) => {
      const s = byId.get(app.id);
      if (!s) return { ...app, number: undefined, installed: false, enabled: true, settings: defaultSettingsOf(app.id) };
      return {
        ...app,
        number: s.number || undefined,
        name: isCompany(app.id) && s.installed ? s.name : app.name,
        installed: s.installed,
        enabled: s.enabled,
        settings: s.installed ? s.settings : defaultSettingsOf(app.id),
      };
    });
    const added = list
      .filter((s) => s.kind === 'shipping' && s.id.startsWith('co_') && s.installed)
      .map((s) => ({ ...companyApp(s.id, s.name), number: s.number || undefined, installed: true, enabled: s.enabled, settings: s.settings }));
    return [...merged, ...added];
  });
}

async function attemptWithFields(run: () => Promise<unknown>): Promise<SaveResult | undefined> {
  try {
    await run();
    await loadIntegrations();
    return undefined;
  } catch (e) {
    const fields = e instanceof ApiError ? e.fields : {};
    // The notification names the actual reasons: some fields the server checks have no input of
    // their own on the page (2026-12-01 review).
    const reasons = [...new Set(Object.values(fields))].slice(0, 3).join('\n');
    return { error: reasons || errorMessage(e), fields };
  }
}

const attempt = (run: () => Promise<unknown>): Promise<Result> => attemptWithFields(run).then((r) => r?.error);

export function installApp(app: Integration): Promise<Result> {
  return attempt(() => api('POST', `/admin/integrations/${app.id}/install`, { kind: app.kind, name: app.name, settings: app.settings }));
}

export function uninstallApp(app: Integration): Promise<Result> {
  return attempt(() => api('POST', `/admin/integrations/${app.id}/uninstall`, {}));
}

/**
 * Saves an app's on/off and settings. A shipping method that would serve a governorate another
 * enabled method serves is refused, with the message under that governorate (`rate:<name>`).
 * A carrier's balance and amount owed stay as the account movements left them.
 */
export function saveAppSettings(app: Integration, enabled: boolean, settings: IntegrationSettings): Promise<SaveResult | undefined> {
  return attemptWithFields(() => api('PUT', `/admin/integrations/${app.id}/settings`, { enabled, settings }));
}

/** Adds a shipping company; returns its new id. */
export async function addShippingCompany(name: string): Promise<{ id?: string; error?: string }> {
  try {
    const res = await api<{ data: ServerApp }>('POST', '/admin/integrations/shipping', { name });
    await loadIntegrations();
    return { id: res.data.id };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

/** Deletes a shipping company that has no orders being prepared or on their way. */
export function deleteShippingCompany(app: Integration): Promise<Result> {
  return attempt(() => api('DELETE', `/admin/integrations/${app.id}`));
}

/**
 * Saves only how the store pays a shipping company (owner, 2026-11-28), so the account shows for
 * the chosen mode at once; the rest of the settings page keeps its normal save.
 */
export function saveCarrierBilling(app: Integration, billing: NonNullable<IntegrationSettings['billing']>): Promise<SaveResult | undefined> {
  return attemptWithFields(() => api('PUT', `/admin/integrations/${app.id}/billing`, billing));
}
