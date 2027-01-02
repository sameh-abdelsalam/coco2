import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, CheckCircle2, Clock, Share2, XCircle } from 'lucide-react';
import { DetailsTable } from '@/components/data-table';
import { loadAdLog, useAdLog, useLiveAdLog } from '@/lib/api/ads-api';
import { useCollection } from '@/lib/collection';
import { settingsStore, type AdPlatform } from '@/lib/settings-store';
import { cairoFormat } from '@/lib/order-dates';

const NAMES: Record<AdPlatform, string> = { meta: 'ميتا', tiktok: 'تيك توك', google: 'جوجل', snapchat: 'سناب شات' };
const timeFmt = cairoFormat({ timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', hour: 'numeric', minute: '2-digit' });

function Result({ status, error }: { status: string; error?: string }) {
  if (status === 'sent')
    return (
      <span className="inline-flex items-center gap-1 text-[var(--c-brand)]">
        <CheckCircle2 className="w-3.5 h-3.5" />
        وصل
      </span>
    );
  if (status === 'pending')
    return (
      <span className="inline-flex items-center gap-1 text-[var(--c-text-2)]">
        <Clock className="w-3.5 h-3.5" />
        بانتظار الإرسال
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 text-rose-700" title={error}>
      <XCircle className="w-3.5 h-3.5" />
      فشل
    </span>
  );
}

/**
 * Ad tracking at a glance, from the real log of events the server sent (GET /admin/ads/events):
 * the platforms turned on, the last day's sent, waiting and failed events, and the latest events.
 * The settings and the full log are in Settings > تتبع الإعلانات.
 */
export function AdTrackingCard({ rows = 5 }: { rows?: number }) {
  const navigate = useNavigate();
  const [settings] = useCollection(settingsStore);
  const log = useAdLog();
  useLiveAdLog();
  // A failed read (loadAdLog reports it) never stays "loading" or shows zeros as real counts.
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (log.loaded) return;
    let live = true;
    void loadAdLog()
      .catch(() => undefined)
      .then(() => {
        if (live) setTried(true);
      });
    return () => {
      live = false;
    };
  }, [log.loaded]);
  const count = (n: number) => (log.loaded ? n : '-');
  const t = settings[0]?.tracking;
  const on = (Object.keys(NAMES) as AdPlatform[]).filter((p) => t?.[p]?.enabled && t[p].id);
  const stat = 'rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)] p-3';

  return (
    <Card
      icon={Share2}
      title="تتبع الإعلانات"
      description={on.length ? `مفعّل على: ${on.map((p) => NAMES[p]).join('، ')}` : 'لا توجد منصة إعلانات مفعّلة بعد.'}
      bodyClassName="p-5 sm:p-6 space-y-4"
      aside={
        <button
          type="button"
          onClick={() => navigate('/ads/events')}
          className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] cursor-pointer"
        >
          الأحداث والسجل الكامل
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      }
    >
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className={stat}>
          <span className="block text-[11px] text-[var(--c-text-2)]">وصلت للمنصات (آخر يوم)</span>
          <span className="block text-lg text-[var(--c-brand)]">{count(log.health.sent)}</span>
        </div>
        <div className={stat}>
          <span className="block text-[11px] text-[var(--c-text-2)]">بانتظار الإرسال</span>
          <span className="block text-lg text-[var(--c-text)]">{count(log.health.pending)}</span>
        </div>
        <div className={stat}>
          <span className="block text-[11px] text-[var(--c-text-2)]">فشل إرسالها</span>
          <span className={log.health.failed ? 'block text-lg text-rose-700' : 'block text-lg text-[var(--c-text)]'}>{count(log.health.failed)}</span>
        </div>
      </div>
      {log.events.length === 0 ? (
        <p className="text-xs text-[var(--c-muted)] text-center">
          {!log.loaded
            ? tried
              ? 'تعذّر تحميل السجل.'
              : 'جارٍ تحميل السجل...'
            : !t?.serverSide
              ? 'الإرسال من المنصة متوقف، فتُرسل الأحداث من متصفح العميل فقط. فعّله من «إرسال الأحداث» في الإعدادات حتى لا تضيع الأحداث مع مانعات الإعلانات.'
              : 'لم تُرسل أحداث بعد. تظهر هنا بعد أول زيارة أو طلب من المتجر.'}
        </p>
      ) : (
        <DetailsTable
          headers={['الحدث', 'المنصة', 'الطلب', 'الوقت', 'النتيجة']}
          rows={log.events
            .slice(0, rows)
            .map((e) => [e.event, NAMES[e.platform] ?? e.platform, e.orderNumber || '-', timeFmt.format(new Date(e.at)), <Result status={e.status} error={e.error} />])}
        />
      )}
    </Card>
  );
}
