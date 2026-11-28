import { api, errorMessage, isApiMode } from '@/lib/api/client';
import { defaultSettingsOf, integrationsStore, type Integration, type IntegrationSettings } from '@/lib/integrations-store';
import { keepAccount } from '@/lib/carrier-billing';

/**
 * Payment and shipping apps on the API (`/admin/integrations`). The app catalog (names, logos,
 * descriptions) stays in `integrationsStore`; the server keeps only each app's installed state,
 * on/off and settings, which are merged into the catalog here. Without the API the store is
 * changed directly, as before. Each write returns the error message, or undefined when saved.
 */

type Result = string | undefined;

interface ServerApp {
  id: string;
  installed: boolean;
  enabled: boolean;
  settings: IntegrationSettings;
}

/** Loads the store's apps: an app the server does not know is not installed. */
export async function loadIntegrations() {
  const res = await api<{ data: ServerApp[] | null }>('GET', '/admin/integrations');
  const byId = new Map((res.data ?? []).map((x) => [x.id, x]));
  integrationsStore.set((prev) =>
    prev.map((app) => {
      const s = byId.get(app.id);
      return s ? { ...app, installed: s.installed, enabled: s.enabled, settings: s.installed ? s.settings : defaultSettingsOf(app.id) } : { ...app, installed: false, enabled: true, settings: defaultSettingsOf(app.id) };
    }),
  );
}

async function attempt(run: () => Promise<unknown>): Promise<Result> {
  try {
    await run();
    await loadIntegrations();
    return undefined;
  } catch (e) {
    return errorMessage(e);
  }
}

export function installApp(app: Integration): Promise<Result> {
  if (!isApiMode) {
    integrationsStore.update(app.id, { installed: true });
    return Promise.resolve(undefined);
  }
  return attempt(() => api('POST', `/admin/integrations/${app.id}/install`, { kind: app.kind, name: app.name, settings: app.settings }));
}

export function uninstallApp(app: Integration): Promise<Result> {
  if (!isApiMode) {
    integrationsStore.update(app.id, { installed: false, enabled: true, settings: defaultSettingsOf(app.id) });
    return Promise.resolve(undefined);
  }
  return attempt(() => api('POST', `/admin/integrations/${app.id}/uninstall`, {}));
}

/**
 * Saves an app's on/off and settings. A new default carrier clears the old one, and a carrier's
 * balance and amount owed stay as the account movements left them (the server does the same).
 */
export function saveAppSettings(app: Integration, enabled: boolean, settings: IntegrationSettings): Promise<Result> {
  if (!isApiMode) {
    settings = { ...settings, billing: keepAccount(settings.billing, integrationsStore.get(app.id)?.settings.billing) };
    if (app.kind === 'shipping' && settings.isDefault) {
      integrationsStore.set((prev) => prev.map((x) => (x.kind === 'shipping' && x.id !== app.id && x.settings.isDefault ? { ...x, settings: { ...x.settings, isDefault: false } } : x)));
    }
    integrationsStore.update(app.id, { enabled, settings });
    return Promise.resolve(undefined);
  }
  return attempt(() => api('PUT', `/admin/integrations/${app.id}/settings`, { enabled, settings }));
}
