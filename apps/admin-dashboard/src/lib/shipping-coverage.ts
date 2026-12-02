import type { Integration } from '@/lib/integrations-store';

/**
 * One shipping method per governorate (owner, 2026-11-28): a governorate is served by the enabled
 * shipping method that ships there with a price. The server checks the same rule
 * (`internal/integrations/coverage.go`) and refuses an overlap; the store prices each governorate
 * from the method that serves it.
 */

export const servesGovernorate = (app: Integration, governorate: string): boolean => {
  if (app.kind !== 'shipping' || !app.installed || !app.enabled) return false;
  const r = app.settings.rates?.[governorate];
  // A cleared price may come back as null; the server's rule is "a price is set" (Price != nil).
  return !!r && r.ships && r.price != null;
};

/**
 * SH number order (older first), the order the server uses when overlaps exist from before the rule.
 * Ties go by id compared as plain text, as Go compares strings (localeCompare could pick another method).
 */
const byNumber = (apps: Integration[]) =>
  apps
    .filter((a) => a.kind === 'shipping')
    .sort((a, b) => (Number(a.number?.replace('SH-', '')) || 1e9) - (Number(b.number?.replace('SH-', '')) || 1e9) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** For each governorate another enabled method serves, that method's name (excluding `exceptId`). */
export function servedElsewhere(apps: Integration[], exceptId: string): Record<string, string> {
  const out: Record<string, string> = {};
  const self = apps.find((a) => a.id === exceptId);
  // Two methods sharing a governorate from before the rule used to block each other, so saving
  // either one failed (third live review, H-12). Now the method that serves it today (the older SH
  // number, as the store picks) keeps it, and only the newer one is asked to stop it. A governorate
  // this method does not serve yet is still refused when any other method serves it.
  let before = true;
  for (const a of byNumber(apps)) {
    if (a.id === exceptId) {
      before = false;
      continue;
    }
    for (const gov of Object.keys(a.settings.rates ?? {})) {
      const keeps = !before && !!self && servesGovernorate(self, gov);
      if (!out[gov] && !keeps && servesGovernorate(a, gov)) out[gov] = a.name;
    }
  }
  return out;
}

/** Governorates served by more than one enabled method (possible only for stores from before the rule). */
export function overlaps(apps: Integration[]): { governorate: string; methods: string[] }[] {
  const by: Record<string, string[]> = {};
  for (const a of byNumber(apps)) {
    for (const gov of Object.keys(a.settings.rates ?? {})) {
      if (servesGovernorate(a, gov)) (by[gov] ??= []).push(a.name);
    }
  }
  return Object.entries(by)
    .filter(([, m]) => m.length > 1)
    .map(([governorate, methods]) => ({ governorate, methods }));
}

/** The id of the enabled method that serves a governorate (the older number when overlaps remain). */
export const servingMethodId = (apps: Integration[], governorate: string): string | undefined =>
  byNumber(apps).find((a) => servesGovernorate(a, governorate))?.id;
