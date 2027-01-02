import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The save rule (owner, 2026-12-04), checked over the source so it cannot be broken by accident:
 * nothing saves by itself, and no save or cancel button floats over the page. The save row sits
 * inside the container it belongs to, or at the end of the group of settings it saves.
 */
const SRC = join(__dirname, '..', '..');

function sourceFiles(dir = SRC): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.name === '__tests__') continue;
    if (entry.isDirectory()) out.push(...sourceFiles(path));
    else if (/\.tsx?$/.test(entry.name)) out.push(path);
  }
  return out;
}

const files = sourceFiles();
const read = (f: string) => readFileSync(f, 'utf8');

describe('manual saving only', () => {
  it('has no floating save or cancel button left anywhere', () => {
    for (const f of files) {
      const s = read(f);
      expect(s, f).not.toContain('floatingSaveBtnCls');
      expect(s, f).not.toContain('floatingCancelBtnCls');
      expect(s, f).not.toContain('CornerActions');
      expect(s, f).not.toContain('form-actions-corner');
    }
  });

  it('keeps no autosave: no debounce or timer that writes by itself', () => {
    for (const f of files) {
      const s = read(f);
      expect(s.toLowerCase(), f).not.toContain('autosave');
      expect(s, f).not.toContain('use-billing-autosave');
    }
  });

  /**
   * The one save helper every page uses, and the one hook that scopes a save to its container, so
   * a new page cannot grow a save of its own shape.
   */
  it('saves through the shared form helpers only', () => {
    const form = read(join(SRC, 'components', 'common', 'form.tsx'));
    expect(form).toContain('export const FormActions');
    expect(form).toContain('export const SectionActions');
    const hook = read(join(SRC, 'lib', 'section-save.ts'));
    expect(hook).toContain('export function useSectionSaves');
    // A container's save sends the saved settings with only its own fields from the draft.
    expect(hook).toContain('scope(opts.draft, opts.saved)');
  });

  it('puts a save row in every settings container that the merchant edits', () => {
    // Pages of settings whose containers must each carry their own save.
    const owners = [
      join(SRC, 'components', 'settings', 'StoreSettings.tsx'),
      join(SRC, 'components', 'abandoned-carts', 'QuietHoursCard.tsx'),
      join(SRC, 'components', 'returns', 'ReturnWindowCard.tsx'),
      join(SRC, 'components', 'products', 'LowStockCard.tsx'),
      join(SRC, 'components', 'shipping', 'PolicyTextCard.tsx'),
      join(SRC, 'components', 'payments', 'TransferTimes.tsx'),
      join(SRC, 'components', 'abandoned-carts', 'FreeTextCard.tsx'),
      join(SRC, 'components', 'customers', 'CustomerSettings.tsx'),
      join(SRC, 'components', 'suspect-orders', 'ReviewSettings.tsx'),
      join(SRC, 'components', 'settings', 'AccountChangeCards.tsx'),
      join(SRC, 'components', 'shipping', 'ShippingPolicies.tsx'),
      join(SRC, 'components', 'shipping', 'ShippingPricing.tsx'),
      join(SRC, 'components', 'shipping', 'ShippingBillingSection.tsx'),
      join(SRC, 'components', 'settings', 'confirmation', 'ConfirmationRulesCards.tsx'),
      join(SRC, 'components', 'settings', 'confirmation', 'ConfirmationMessagesCard.tsx'),
      join(SRC, 'components', 'settings', 'confirmation', 'LinkNumberCard.tsx'),
      join(SRC, 'components', 'settings', 'tracking', 'PlatformsCard.tsx'),
      join(SRC, 'components', 'settings', 'tracking', 'ConversionSignalsCard.tsx'),
      join(SRC, 'components', 'settings', 'tracking', 'PurchaseMomentCard.tsx'),
    ];
    for (const f of owners) expect(read(f), f).toMatch(/<(SectionActions|FormActions|SettingsStep)/);
  });

  it('leaves no save row loose on a settings page', () => {
    // A create or edit page saves one record whole, so its one save sits at the end of the page;
    // a settings page has containers, and each of them saves itself.
    const settingsPage = read(join(SRC, 'components', 'settings', 'SettingsPage.tsx'));
    expect(settingsPage).not.toContain('<FormActions');
    const storeTab = read(join(SRC, 'components', 'settings', 'StoreSettings.tsx'));
    expect(storeTab).not.toContain('<FormActions');
    expect(storeTab).toContain('useSettingsDraft');
    // The ads pages save the same way, through the same shared hook.
    const adsPage = read(join(SRC, 'components', 'ads', 'EventsSettings.tsx'));
    expect(adsPage).not.toContain('<FormActions');
    expect(adsPage).toContain('useSettingsDraft');
    expect(read(join(SRC, 'lib', 'settings-draft.ts'))).toContain('useSectionSaves');
  });
});
