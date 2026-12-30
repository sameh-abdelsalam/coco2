import { useState } from 'react';
import { Field, FormActions, inputCls } from '@/components/common/form';
import { currentActor } from '@/components/common/PinGate';
import { notify } from '@/lib/notify';
import { setTracking } from '@/lib/order-flow/steps';
import type { FullOrder } from '@/types';

/** The tracking number of an order already out: many ship before the company gives one (bulk shipping never asks). */
export function TrackingField({ order }: { order: FullOrder }) {
  const saved = order.trackingNumber === '-' ? '' : order.trackingNumber;
  const [typed, setTyped] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const value = typed ?? saved;
  const dirty = value.trim() !== saved;
  const save = async () => {
    setSaving(true);
    const failed = await setTracking(order.id, value.trim(), currentActor());
    setSaving(false);
    setError(failed);
    if (failed) return;
    setTyped(undefined);
    notify.success('تم حفظ رقم التتبع', { description: order.orderNumber });
  };
  return (
    <div className="space-y-2">
      <Field label="رقم البوليصة أو التتبع" hint="يظهر للعميل في صفحة متابعة الطلب." error={error} className="max-w-sm">
        <input value={value} onChange={(e) => setTyped(e.target.value)} dir="ltr" className={inputCls} />
      </Field>
      <FormActions saveLabel="حفظ" onSave={() => void save()} saving={saving} disabled={!dirty} dirty={dirty} />
    </div>
  );
}
