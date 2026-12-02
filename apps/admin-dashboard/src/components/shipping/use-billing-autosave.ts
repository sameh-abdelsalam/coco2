import { useEffect, useRef } from 'react';
import { integrationsStore, type ShippingBilling } from '@/lib/integrations-store';
import { saveCarrierBilling } from '@/lib/api/integrations-api';
import { validateBilling } from '@/lib/carrier-billing';
import type { FieldErrors } from '@/components/common/form';
import { notify } from '@/lib/notify';

/** The billing settings the merchant chooses (the balance and the amount owed come from movements). */
const choice = (b?: ShippingBilling) => (b ? JSON.stringify([b.mode, b.settlement, b.settleDays, b.payMethod, b.payTiming, b.depositAmount, b.lowBalanceAt]) : '');

/**
 * Saves how the store pays a shipping company as soon as the choice is complete (owner,
 * 2026-11-28), so the company account and its movements show for that mode at once and the
 * merchant never has to save, come back and save again. An incomplete choice shows its error
 * under its own field and waits for that field only.
 */
export function useBillingAutosave(appId: string, billing: ShippingBilling | undefined, active: boolean, onErrors: (e: FieldErrors) => void) {
  const timer = useRef<number | null>(null);
  // Saves run one after another, so an older choice can never land after a newer one; a choice
  // already replaced before its turn is skipped. `sent` is the last choice sent (the saved one in
  // the store is not updated until its save returns, so going back to it mid-save still saves).
  const queue = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef('');
  const sent = useRef<string | undefined>(undefined);
  const key = choice(billing);

  useEffect(() => {
    latest.current = key;
    if (!active || !billing) return;
    const app = integrationsStore.get(appId);
    if (!app?.installed || key === (sent.current ?? choice(app.settings.billing))) return;
    const errors = validateBilling(billing);
    onErrors(errors);
    if (Object.keys(errors).length) return;
    const mine = key;
    timer.current = window.setTimeout(() => {
      sent.current = mine;
      queue.current = queue.current.then(async () => {
        if (latest.current !== mine) {
          if (sent.current === mine) sent.current = undefined;
          return;
        }
        const res = await saveCarrierBilling(app, billing);
        if (res) {
          if (sent.current === mine) sent.current = undefined;
          if (latest.current === mine) onErrors(res.fields);
          notify.error('تعذّر حفظ طريقة المحاسبة', { description: res.error });
          return;
        }
        // Saved: the store holds it now, so later choices are compared with the store again
        // (a change made elsewhere afterwards is never hidden behind this old choice).
        if (sent.current === mine) sent.current = undefined;
        notify.success(`تم حفظ طريقة المحاسبة مع ${app.name}`);
      });
    }, 600);
    return () => void (timer.current && window.clearTimeout(timer.current));
  }, [appId, key, active]); // eslint-disable-line react-hooks/exhaustive-deps
}
