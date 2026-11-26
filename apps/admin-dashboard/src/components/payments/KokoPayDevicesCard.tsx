import { useCallback, useEffect, useState } from 'react';
import { Smartphone } from 'lucide-react';
import { SettingsCard } from '@/components/settings/SettingsCard';
import { StatusPill } from '@/components/common/StatusPill';
import { ConfirmDialog, RecordNo } from '@/components/data-table';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { errorMessage, isApiMode } from '@/lib/api/client';
import { currentUser } from '@/lib/api/session';
import { isDeviceOnline, loadPayDevices, stopPayDevice } from '@/lib/api/team-api';
import type { PayDevice } from '@/lib/api/pay-gateway-api';
import { notify } from '@/lib/notify';

/**
 * أجهزة Koko Pay (in إدارة الدفع, owner 2026-11-26): the phones running the Koko Pay app, which
 * read the wallet's receipts and confirm transfers, with their numbers (DV-), last contact and
 * state. The owner stops a device at once (lost phone, staff change). Works on the API only.
 */
export function KokoPayDevicesCard() {
  const [list, setList] = useState<PayDevice[] | null>(null);
  const [stopping, setStopping] = useState<PayDevice | null>(null);
  const isOwner = currentUser()?.role === 'owner';

  const reload = useCallback(async () => {
    try {
      setList(await loadPayDevices());
    } catch (e) {
      notify.error('تعذّر تحميل أجهزة Koko Pay', { description: errorMessage(e) });
      setList([]);
    }
  }, []);

  useEffect(() => {
    if (!isApiMode) return;
    void reload();
    const t = window.setInterval(() => void reload(), 30_000);
    return () => window.clearInterval(t);
  }, [reload]);

  if (!isApiMode) return null;

  const seen = (d: PayDevice) => (d.lastSeenAt ? new Date(d.lastSeenAt).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' }) : 'لم يتصل بعد');

  return (
    <SettingsCard title="أجهزة Koko Pay" hint="الهواتف التي تقرأ رسائل المحفظة وتؤكد التحويلات تلقائيًا. أوقف أي جهاز فورًا إذا فُقد أو تغيّر من يستخدمه.">
      {list === null ? (
        <div className="flex justify-center py-4">
          <DotsSpinner />
        </div>
      ) : list.length === 0 ? (
        <p className="text-xs text-[#526174]">لا توجد أجهزة مربوطة بعد. ثبّت تطبيق Koko Pay على هاتف المحفظة وسجّل الدخول بحسابك.</p>
      ) : (
        <div className="rounded-container border border-[#C5CED9] divide-y divide-[#E1E7EE] text-xs">
          {list.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
              <div className="flex items-center gap-2" data-no-tatweel>
                <Smartphone size={16} className="text-[#526174]" />
                <div>
                  <span className="font-bold text-[#17212F]">{d.name || 'جهاز'}</span>
                  <RecordNo number={d.number} />
                </div>
              </div>
              <span className="text-[#526174]" data-no-tatweel>
                {d.userName} - آخر اتصال: {seen(d)}
              </span>
              {d.revoked ? (
                <StatusPill ok={false} okText="" badText="موقوف" />
              ) : (
                <div className="flex items-center gap-2">
                  <StatusPill ok={isDeviceOnline(d)} okText="متصل" badText="غير متصل" />
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => setStopping(d)}
                      className="motion-micro h-7 px-2.5 rounded-control border border-rose-200 bg-white text-rose-600 text-[11px] font-bold cursor-pointer"
                    >
                      إيقاف
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <ConfirmDialog
        open={stopping !== null}
        destructive
        title={`إيقاف ${stopping?.name || 'الجهاز'} ${stopping?.number ?? ''}`}
        description="يتوقف هذا الجهاز فورًا عن قراءة الرسائل وتأكيد التحويلات، ويحتاج تسجيل الدخول من جديد ليعمل."
        confirmLabel="إيقاف الجهاز"
        doneMessage={false}
        onConfirm={() => {
          const d = stopping;
          setStopping(null);
          if (!d) return;
          void stopPayDevice(d.id)
            .then(() => {
              notify.success('تم إيقاف الجهاز', { description: `${d.name} ${d.number ?? ''}` });
              return reload();
            })
            .catch((e) => notify.error('تعذّر إيقاف الجهاز', { description: errorMessage(e) }));
        }}
        onCancel={() => setStopping(null)}
      />
    </SettingsCard>
  );
}
