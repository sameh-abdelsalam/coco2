import { api, errorMessage } from '@/lib/api/client';
import { defaultSettingsOf, integrationsStore, type Integration, type IntegrationSettings } from '@/lib/integrations-store';

/**
 * Payment and shipping apps on the API (`/admin/integrations`). The app catalog (names, logos,
 * descriptions) stays in `integrationsStore`; the server keeps only each app's installed state,
 * on/off and settings, which are merged into the catalog here. Each write returns the error
 * message, or undefined when saved.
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
  return attempt(() => api('POST', `/admin/integrations/${app.id}/install`, { kind: app.kind, name: app.name, settings: app.settings }));
}

export function uninstallApp(app: Integration): Promise<Result> {
  return attempt(() => api('POST', `/admin/integrations/${app.id}/uninstall`, {}));
}

/**
 * Saves an app's on/off and settings. A new default carrier clears the old one, and a carrier's
 * balance and amount owed stay as the account movements left them (the server does the same).
 */
export function saveAppSettings(app: Integration, enabled: boolean, settings: IntegrationSettings): Promise<Result> {
  return attempt(() => api('PUT', `/admin/integrations/${app.id}/settings`, { enabled, settings }));
}
