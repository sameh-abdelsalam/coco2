import { useState } from 'react';
import { Smartphone } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { StatusPill } from '@/components/common/StatusPill';
import { ConfirmDialog } from '@/components/data-table';
import { LinkPhone } from '@/components/payments/LinkPhone';
import { errorMessage } from '@/lib/api/client';
import { currentUser } from '@/lib/api/session';
import { deviceProblems, isDeviceOnline, refreshPayGateway, removePayDevice, usePayGateway, type PayDevice } from '@/lib/api/pay-gateway-api';
import { cairoFormat } from '@/lib/order-dates';
import { notify } from '@/lib/notify';

/**
 * أجهزة CoCo Pay (in إدارة الدفع, owner 2026-11-26): the phones that read the wallets' messages, with their last
 * contact and what each one needs. The owner links another one or removes one at once (lost phone, staff change).
 */
export function CocoPayDevicesCard() {
  const { devices } = usePayGateway();
  const [removing, setRemoving] = useState<PayDevice | null>(null);
  const isOwner = currentUser()?.role === 'owner';
  const seen = (d: PayDevice) => cairoFormat({ timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(d.lastSeenAt));

  return (
    <Card icon={Smartphone} title="أجهزة CoCo Pay" description="الهواتف التي تقرأ رسائل التحويل وتؤكد الدفع تلقائيًا. أزل أي هاتف فورًا إذا فُقد أو تغيّر من يستخدمه.">
      {devices.length > 0 && (
        <div className="mb-3 rounded-container border border-[var(--c-line)] divide-y divide-[var(--c-line)] text-xs">
          {devices.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
              <div className="flex items-center gap-2">
                <Smartphone size={16} className="text-[var(--c-text-2)]" />
                <span className="font-bold text-[var(--c-text)]">{d.name || 'هاتف'}</span>
              </div>
              <span className="text-[var(--c-text-2)]">آخر اتصال: {seen(d)}</span>
              <div className="flex items-center gap-2">
                <StatusPill ok={isDeviceOnline(d)} okText="متصل" badText="غير متصل" />
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => setRemoving(d)}
                    className="motion-micro h-7 px-2.5 rounded-control border border-rose-300 bg-[var(--c-surface)] text-rose-700 text-[11px] font-bold cursor-pointer"
                  >
                    إزالة
                  </button>
                )}
              </div>
              {deviceProblems(d).length > 0 && (
                <ul className="basis-full space-y-0.5 text-[11px] text-amber-700">
                  {deviceProblems(d).map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
      <LinkPhone />
      <ConfirmDialog
        open={removing !== null}
        destructive
        title={`إزالة ${removing?.name || 'الهاتف'}`}
        description="يتوقف هذا الهاتف فورًا عن تأكيد التحويلات، ويحتاج كود ربط جديدًا ليعمل من جديد."
        confirmLabel="إزالة الهاتف"
        doneMessage={false}
        onConfirm={() => {
          const d = removing;
          setRemoving(null);
          if (!d) return;
          void removePayDevice(d.id)
            .then(() => {
              notify.success('تمت إزالة الهاتف', { description: d.name });
              return refreshPayGateway();
            })
            .catch((e) => notify.error('تعذّرت إزالة الهاتف', { description: errorMessage(e) }));
        }}
        onCancel={() => setRemoving(null)}
      />
    </Card>
  );
}
