import { Collapse } from '@/components/ui/collapse';
import { useEffect, useRef, useState } from 'react';
import { Activity, CheckCircle2, ChevronDown, Clock, RefreshCw, RotateCcw, XCircle } from 'lucide-react';
import { cn } from 'cn';
import type { AdPlatform } from '@/lib/settings-store';
import { loadAdLog, retryFailed, useAdLog, useLiveAdLog } from '@/lib/api/ads-api';
import { useOpenInView } from '@/hooks/use-open-in-view';
import { Card } from '@/components/ui/card';
import { Stat } from '@/components/common/ModulePage';
import { PLATFORMS, PLATFORM_NAME } from './tracking-config';
import { cairoFormat } from '@/lib/order-dates';
import { OrderLink } from '@/components/data-table/record-no';

/** Latest server events; failed events link directly to the affected platform settings. */
export function RecentEventsCard({ onFixPlatform }: { onFixPlatform: (platform: AdPlatform) => void }) {
  const [openEvent, setOpenEvent] = useState<string | null>(null);
  const { events, health, loaded } = useAdLog();
  useLiveAdLog();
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
    'motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control border border-[var(--c-line-strong)] bg-[var(--c-surface)] text-xs font-bold text-[var(--c-text)] cursor-pointer';
  return (
    <Card
      icon={Activity}
      title={`آخر الأحداث المرسلة من المنصة (${PLATFORM_NAME})`}
      description="كل حدث أرسلته المنصة إلى منصات الإعلانات ورد المنصة عليه. الحدث الفاشل يُعاد تلقائيًا حتى 6 مرات، والخطأ الدائم يظهر سببه هنا."
    >
      <div className="motion-stagger grid grid-cols-3 gap-2">
        <Stat label="نجح خلال 24 ساعة" value={health.sent} tone="text-[var(--c-brand)]" />
        <Stat label="في الانتظار" value={health.pending} tone="text-amber-600" />
        <Stat label="فشل خلال 24 ساعة" value={health.failed} tone="text-rose-700" />
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
        <span className="flex items-center gap-1.5">
          <button type="button" onClick={() => loadAdLog()} className={btn}>
            <RefreshCw className="w-3.5 h-3.5 text-[var(--c-brand)]" />
            تحديث
          </button>
          {health.failed > 0 && (
            <button type="button" onClick={() => retryFailed()} className={btn}>
              <RotateCcw className="w-3.5 h-3.5 text-[var(--c-brand)]" />
              إعادة إرسال الفاشل
            </button>
          )}
        </span>
      </div>
      {events.length === 0 && !loaded && tried && <p className="text-xs text-rose-700">تعذّر تحميل السجل.</p>}
      {events.length === 0 && loaded && <p className="text-xs text-[var(--c-muted)]">لم يُرسل أي حدث بعد. فعّل منصة واحفظ رمز الوصول، ثم جرّب «إرسال حدث تجريبي».</p>}
      <div className="rounded-container border border-[var(--c-line)] overflow-hidden divide-y divide-[var(--c-line)]">
        {events.map((e) => (
          <EventRow key={e.id} e={e} open={openEvent === e.id} onToggle={() => setOpenEvent(openEvent === e.id ? null : e.id)} onFixPlatform={onFixPlatform} />
        ))}
      </div>
    </Card>
  );
}

/** One event: on a phone its order and time go under its name. */
function EventRow({
  e,
  open,
  onToggle,
  onFixPlatform,
}: {
  e: ReturnType<typeof useAdLog>['events'][number];
  open: boolean;
  onToggle: () => void;
  onFixPlatform: (platform: AdPlatform) => void;
}) {
  const p = PLATFORMS.find((x) => x.key === e.platform);
  const ref = useRef<HTMLDivElement>(null);
  useOpenInView(open, ref);
  return (
    <div ref={ref} className={cn(open && 'bg-rose-50/60')}>
      <div className="grid grid-cols-[2rem_1fr_auto] md:grid-cols-[2rem_1fr_1fr_1fr_auto] gap-x-3 gap-y-1 items-center px-3 py-2 text-xs">
        <span>{p?.icon}</span>
        <span className="font-bold font-mono text-[var(--c-text)]" dir="ltr">
          {e.event}
        </span>
        <span className="max-md:order-1 max-md:col-start-2 font-mono text-[var(--c-text-2)]">{e.orderNumber ? <OrderLink orderNumber={e.orderNumber} /> : '-'}</span>
        <span className="max-md:order-1 text-[var(--c-text-2)]">
          {cairoFormat({ timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', hour: 'numeric', minute: '2-digit' }).format(new Date(e.at))}
        </span>
        {e.status === 'pending' ? (
          <span className="inline-flex items-center gap-1 font-bold text-amber-700">
            <Clock className="w-3.5 h-3.5" />
            {e.attempts > 0 ? `محاولة ${e.attempts + 1}` : 'في الانتظار'}
          </span>
        ) : e.ok ? (
          <span className="inline-flex items-center gap-1 font-bold text-[var(--c-brand)]">
            <CheckCircle2 className="w-3.5 h-3.5" />
            نجح
          </span>
        ) : (
          <button type="button" onClick={onToggle} aria-expanded={open} className="inline-flex items-center gap-1 font-bold text-rose-600 cursor-pointer">
            <XCircle className="w-3.5 h-3.5" />
            فشل
            <ChevronDown className={cn('motion-micro w-3.5 h-3.5', open && 'rotate-180')} />
          </button>
        )}
      </div>
      <Collapse open={!!(open && e.error)}>
        <div className="px-3 pb-2.5 flex flex-wrap items-center gap-2 text-xs text-rose-800">
          <p>
            <span className="font-bold">تفاصيل الخطأ: </span>
            {e.error}
          </p>
          <button
            type="button"
            onClick={() => onFixPlatform(e.platform)}
            className="motion-micro motion-press px-3 py-1.5 rounded-control bg-rose-700 text-white hover:bg-rose-800 font-bold cursor-pointer"
          >
            {e.platform === 'meta' ? 'تحديث رمز ميتا' : `فتح إعدادات ${p?.name ?? 'المنصة'}`}
          </button>
        </div>
      </Collapse>
    </div>
  );
}
