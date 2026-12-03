import { Collapse } from '@/components/ui/collapse';
import { useEffect, useState } from 'react';
import { CheckCircle2, ChevronDown, Clock, RefreshCw, RotateCcw, XCircle } from 'lucide-react';
import { cn } from 'cn';
import type { AdPlatform } from '@/lib/settings-store';
import { loadAdLog, retryFailed, useAdLog } from '@/lib/api/ads-api';
import { SettingsCard } from '../SettingsCard';
import { PLATFORMS, PLATFORM_NAME } from './tracking-config';

/** Latest server events; failed events link directly to the affected platform settings. */
export function RecentEventsCard({ onFixPlatform }: { onFixPlatform: (platform: AdPlatform) => void }) {
  const [openEvent, setOpenEvent] = useState<string | null>(null);
  const { events, health, loaded } = useAdLog();
  // A failed read (loadAdLog reports it) never reads as "no events sent yet".
  const [tried, setTried] = useState(false);
  useEffect(() => {
    let live = true;
    void loadAdLog().then(() => {
      if (live) setTried(true);
    });
    return () => {
      live = false;
    };
  }, []);
  const btn =
    'motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control border border-[#1ED760] bg-white text-xs font-bold text-[#000000] cursor-pointer';
  return (
    <SettingsCard
      title={`آخر الأحداث المرسلة من المنصة (${PLATFORM_NAME})`}
      hint="كل حدث أرسله الخادم إلى منصات الإعلانات ورد المنصة عليه. الحدث الفاشل يُعاد تلقائيًا حتى 6 مرات، والخطأ الدائم يظهر سببه هنا."
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-[#000000]">
          آخر 24 ساعة: <span className="font-bold text-[#000000]">{health.sent} نجح</span>، <span className="font-bold text-[#000000]">{health.pending} في الانتظار</span>،{' '}
          <span className="font-bold text-[#000000]">{health.failed} فشل</span>
        </span>
        <span className="flex items-center gap-1.5">
          <button type="button" onClick={() => loadAdLog()} className={btn}>
            <RefreshCw className="w-3.5 h-3.5 text-[#000000]" />
            تحديث
          </button>
          {health.failed > 0 && (
            <button type="button" onClick={() => retryFailed()} className={btn}>
              <RotateCcw className="w-3.5 h-3.5 text-[#000000]" />
              إعادة إرسال الفاشل
            </button>
          )}
        </span>
      </div>
      {events.length === 0 && !loaded && tried && <p className="text-xs text-[#000000]">تعذّر تحميل السجل.</p>}
      {events.length === 0 && loaded && <p className="text-xs text-[#000000]">لم يُرسل أي حدث بعد. فعّل منصة واحفظ رمز الوصول، ثم جرّب «إرسال حدث تجريبي».</p>}
      <div className="rounded-container border border-[#D4D4D4] overflow-hidden divide-y divide-[#D4D4D4]">
        {events.map((e) => {
          const p = PLATFORMS.find((x) => x.key === e.platform)!;
          const open = openEvent === e.id;
          return (
            <div key={e.id} className={cn(open && 'bg-[#F2F2F2]')}>
              <div className="grid grid-cols-[2rem_1fr_1fr_1fr_auto] gap-3 items-center px-3 py-2 text-xs">
                <span>{p.icon}</span>
                <span className="font-bold font-mono text-[#000000]" dir="ltr">
                  {e.event}
                </span>
                <span className="font-mono text-[#000000]">{e.orderNumber ?? '-'}</span>
                <span className="text-[#000000]">{new Date(e.at).toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>
                {e.status === 'pending' ? (
                  <span className="inline-flex items-center gap-1 font-bold text-[#000000]">
                    <Clock className="w-3.5 h-3.5" />
                    {e.attempts > 0 ? `محاولة ${e.attempts + 1}` : 'في الانتظار'}
                  </span>
                ) : e.ok ? (
                  <span className="inline-flex items-center gap-1 font-bold text-[#000000]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    نجح
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setOpenEvent(open ? null : e.id)}
                    aria-expanded={open}
                    className="inline-flex items-center gap-1 font-bold text-[#000000] cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    فشل
                    <ChevronDown className={cn('w-3.5 h-3.5 transition-transform duration-200', open && 'rotate-180')} />
                  </button>
                )}
              </div>
              <Collapse open={!!(open && e.error)}>
                <div className="px-3 pb-2.5 flex flex-wrap items-center gap-2 text-xs text-[#000000]">
                  <p>
                    <span className="font-bold">تفاصيل الخطأ: </span>
                    {e.error}
                  </p>
                  <button
                    type="button"
                    onClick={() => onFixPlatform(e.platform)}
                    className="motion-micro motion-press px-3 py-1.5 rounded-control bg-[#000000] text-white hover:bg-[#000000] font-bold cursor-pointer"
                  >
                    {e.platform === 'meta' ? 'تحديث رمز ميتا' : `فتح إعدادات ${p.name}`}
                  </button>
                </div>
              </Collapse>
            </div>
          );
        })}
      </div>
    </SettingsCard>
  );
}
