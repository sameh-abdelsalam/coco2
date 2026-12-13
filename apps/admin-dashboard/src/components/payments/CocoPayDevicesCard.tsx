import { useCallback, useEffect, useRef, useState } from 'react';
import { Smartphone } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { StatusPill } from '@/components/common/StatusPill';
import { ConfirmDialog, RecordNo } from '@/components/data-table';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { errorMessage } from '@/lib/api/client';
import { currentUser } from '@/lib/api/session';
import { isDeviceOnline, loadPayDevices, stopPayDevice } from '@/lib/api/team-api';
import { deviceProblems, type PayDevice } from '@/lib/api/pay-gateway-api';
import { formatCairoTime, cairoFormat } from '@/lib/order-dates';
import { notify } from '@/lib/notify';
import { lastSeen, remember } from '@/lib/last-seen';
import { useLiveTick } from '@/lib/live-areas';

/**
 * أجهزة CoCo Pay (in إدارة الدفع, owner 2026-11-26): the phones running the CoCo Pay app, which
 * read the wallet's receipts and confirm transfers, with their numbers (DV-), last contact and
 * state. The owner stops a device at once (lost phone, staff change). Works on the API only.
 */
export function CocoPayDevicesCard() {
  const [list, setList] = useState<PayDevice[] | null>(() => lastSeen<PayDevice[]>('pay-devices') ?? null);
  /** The first read failed: never shown as "no devices". */
  const [failed, setFailed] = useState(false);
  const [stopping, setStopping] = useState<PayDevice | null>(null);
  const isOwner = currentUser()?.role === 'owner';
  // Only the newest read may land (the 30-second poll and a read after a stop can overlap).
  const latest = useRef(0);
  // One error notification per run of failures, not one every 30 seconds.
  const reported = useRef(false);
  const loaded = useRef(lastSeen('pay-devices') !== undefined);

  const reload = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const devices = await loadPayDevices();
      if (ticket !== latest.current) return;
      reported.current = false;
      loaded.current = true;
      setFailed(false);
      setList(remember('pay-devices', devices));
    } catch (e) {
      if (ticket !== latest.current) return;
      if (!reported.current) notify.error('تعذّر تحميل أجهزة CoCo Pay', { description: errorMessage(e) });
      reported.current = true;
      // The devices already on screen stay; with none read yet, the failure is said.
      if (!loaded.current) setFailed(true);
    }
  }, []);

  // Read again when a phone reports or a device is added or stopped (live area pay-devices); each
  // minute the card is drawn again so a silent phone shows offline without a read.
  const tick = useLiveTick('pay-devices');
  const [, setAged] = useState(0);
  useEffect(() => {
    void reload();
  }, [reload, tick]);
  useEffect(() => {
    const t = window.setInterval(() => setAged(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  const lastReceipt = (d: PayDevice) => {
    const at = d.health?.lastReceiptAt;
    return at ? formatCairoTime(at, { dateStyle: 'short', timeStyle: 'short' }) : '';
  };
  const seen = (d: PayDevice) => (d.lastSeenAt ? cairoFormat({ timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(d.lastSeenAt)) : 'لم يتصل بعد');

  return (
    <Card icon={Smartphone} title="أجهزة CoCo Pay" description="الهواتف التي تقرأ رسائل المحفظة وتؤكد التحويلات تلقائيًا. أوقف أي جهاز فورًا إذا فُقد أو تغيّر من يستخدمه.">
      {list === null && failed ? (
        <p className="text-xs text-rose-700">تعذّر تحميل الأجهزة. تُعاد المحاولة تلقائيًا.</p>
      ) : list === null ? (
        <div className="flex justify-center py-4">
          <DotsSpinner />
        </div>
      ) : list.length === 0 ? (
        <p className="text-xs text-[var(--c-text-2)]">لا توجد أجهزة مربوطة بعد. ثبّت تطبيق CoCo Pay على هاتف المحفظة وسجّل الدخول بحسابك.</p>
      ) : (
        <div className="rounded-container border border-[var(--c-line)] divide-y divide-[var(--c-line)] text-xs">
          {list.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
              <div className="flex items-center gap-2">
                <Smartphone size={16} className="text-[var(--c-text-2)]" />
                <div>
                  <span className="font-bold text-[var(--c-text)]">{d.name || 'جهاز'}</span>
                  <RecordNo number={d.number} />
                </div>
              </div>
              <span className="text-[var(--c-text-2)]">
                {d.userName} - آخر اتصال: {seen(d)}
                {lastReceipt(d) && ` - آخر تحويل: ${lastReceipt(d)}`}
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
                      className="motion-micro h-7 px-2.5 rounded-control border border-rose-300 bg-[var(--c-surface)] text-rose-700 text-[11px] font-bold cursor-pointer"
                    >
                      إيقاف
                    </button>
                  )}
                </div>
              )}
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
    </Card>
  );
}
