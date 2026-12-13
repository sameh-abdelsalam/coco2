import { Card } from '@/components/ui/card';
import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { integrationsStore } from '@/lib/integrations-store';
import { useCollection } from '@/lib/collection';
import { saveAppSettings } from '@/lib/api/integrations-api';
import { AppTile } from '@/components/payments/PaymentAppsPage';
import { CocoPaySettingsPage } from '@/components/payments/CocoPaySettingsPage';
import { COCO_PAY_ID, isTransferId } from '@/lib/coco-pay';
import { Field, FormActions, RecordNotFound, UnitInput } from '@/components/common/form';
import { notify } from '@/lib/notify';

const toStr = (n?: number) => (n === undefined ? '' : String(n));
const toNum = (s: string) => (s === '' ? undefined : Number(s));

/** Settings of one installed payment app: CoCo Pay (with its transfer channels) or cash on delivery. */
export const PaymentAppSettingsPage: React.FC<{ appId: string }> = ({ appId }) =>
  appId === COCO_PAY_ID || isTransferId(appId) ? <CocoPaySettingsPage /> : <CodSettings appId={appId} />;

/** Cash on delivery: its own fee and a maximum order value. */
const CodSettings: React.FC<{ appId: string }> = ({ appId }) => {
  const navigate = useNavigate();
  useCollection(integrationsStore);
  const app = integrationsStore.get(appId);
  const [enabled, setEnabled] = useState(app?.enabled ?? true);
  const [extraFee, setExtraFee] = useState(toStr(app?.settings.extraFee));
  const [maxOrderValue, setMaxOrderValue] = useState(toStr(app?.settings.maxOrderValue));
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const available = Boolean(app?.installed && app.kind === 'payment');
  const wasAvailable = useRef(available);
  useEffect(() => {
    if (available && !wasAvailable.current && app) {
      setEnabled(app.enabled);
      setExtraFee(toStr(app.settings.extraFee));
      setMaxOrderValue(toStr(app.settings.maxOrderValue));
    }
    wasAvailable.current = available;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [available]);

  if (!app || !app.installed || app.kind !== 'payment') {
    return (
      <RecordNotFound
        message={app ? `ثبّت ${app.name} أولًا لتضبط إعداداتها.` : 'طريقة الدفع هذه غير موجودة.'}
        backLabel="العودة إلى طرق الدفع"
        onBack={() => navigate('/payments')}
      />
    );
  }

  const handleSave = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    const error = await saveAppSettings(app, enabled, { extraFee: toNum(extraFee), maxOrderValue: toNum(maxOrderValue) });
    savingRef.current = false;
    setSaving(false);
    if (error) return void notify.error(`تعذّر حفظ إعدادات ${app.name}`, { description: error.error });
    notify.success(`تم حفظ إعدادات ${app.name}`);
    navigate('/payments');
  };

  return (
    <div className="space-y-3 pb-8">
      <Card
        iconNode={<AppTile app={app} size="lg" />}
        title={app.name}
        description={app.howItWorks}
        aside={
          <span
            className={cn(
              'px-2 py-0.5 rounded-badge text-[11px] font-bold',
              app.enabled ? 'bg-[var(--c-brand-soft)] text-[var(--c-brand)]' : 'bg-[var(--c-brand-soft)] text-[var(--c-text-2)]',
            )}
          >
            {app.enabled ? 'مفعّلة' : 'موقوفة'}
          </span>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
          <Field label="رسوم الدفع عند الاستلام (اختياري)" hint="تُضاف إلى الطلب عند اختيار الدفع عند الاستلام. مثال: رسوم 10 ج.م تجعل طلب 500 ج.م يُحصَّل منه 510 ج.م.">
            <UnitInput value={extraFee} onChange={setExtraFee} unit="ج.م" />
          </Field>
          <Field label="أقصى قيمة للطلب (اختياري)" hint="لا تظهر هذه الطريقة للطلبات الأعلى من هذه القيمة.">
            <UnitInput value={maxOrderValue} onChange={setMaxOrderValue} unit="ج.م" />
          </Field>
        </div>

        <Switch
          checked={enabled}
          onChange={setEnabled}
          label="هذه الطريقة ظاهرة لعملائك"
          description="أوقفها إذا كنت لا تريد أن يختارها العميل في صفحة الدفع."
          className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
        />

        {/* The save sits inside the container it saves (owner, 2026-12-04), at its end, on the left. */}
        <FormActions saveLabel="حفظ الإعدادات" saving={saving} onSave={() => void handleSave()} onCancel={() => navigate('/payments')} cancelLabel="رجوع" />
      </Card>
    </div>
  );
};
