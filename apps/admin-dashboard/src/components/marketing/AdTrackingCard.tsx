import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, CheckCircle2, Clock, Share2, XCircle } from 'lucide-react';
import { DetailsTable } from '@/components/data-table';
import { loadAdLog, useAdLog } from '@/lib/api/ads-api';
import { useCollection } from '@/lib/collection';
import { settingsStore, type AdPlatform } from '@/lib/settings-store';

const NAMES: Record<AdPlatform, string> = { meta: 'ميتا', tiktok: 'تيك توك', google: 'جوجل', snapchat: 'سناب شات' };
const timeFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function Result({ status, error }: { status: string; error?: string }) {
  if (status === 'sent')
    return (
      <span className="inline-flex items-center gap-1 text-[#000000]">
        <CheckCircle2 className="w-3.5 h-3.5" />
        وصل
      </span>
    );
  if (status === 'pending')
    return (
      <span className="inline-flex items-center gap-1 text-[#000000]">
        <Clock className="w-3.5 h-3.5" />
        بانتظار الإرسال
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 text-[#000000]" title={error}>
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
  // A failed read (loadAdLog reports it) never stays "loading" or shows zeros as real counts.
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (log.loaded) return;
    let live = true;
    void loadAdLog().then(() => {
      if (live) setTried(true);
    });
    return () => {
      live = false;
    };
  }, [log.loaded]);
  const count = (n: number) => (log.loaded ? n : '-');
  const t = settings[0]?.tracking;
  const on = (Object.keys(NAMES) as AdPlatform[]).filter((p) => t?.[p]?.enabled && t[p].id);
  const stat = 'rounded-container bg-[#FFFFFF] border border-[#D4D4D4] p-3';

  return (
    <section className="motion-enter bg-white border border-[#D4D4D4] rounded-surface p-5 sm:p-6 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-icon bg-[#000000] border border-[#D4D4D4] flex items-center justify-center text-[#1ED760]">
            <Share2 className="w-5 h-5" />
          </span>
          <div>
            <h3 className="text-base text-[#000000]">تتبع الإعلانات</h3>
            <p className="text-xs text-[#000000]">{on.length ? `مفعّل على: ${on.map((p) => NAMES[p]).join('، ')}` : 'لا توجد منصة إعلانات مفعّلة بعد.'}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('/settings/tracking')}
          className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs bg-white border border-[#1ED760] text-[#000000] cursor-pointer"
        >
          إعدادات التتبع والسجل الكامل
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className={stat}>
          <span className="block text-[11px] text-[#000000]">وصلت للمنصات (آخر يوم)</span>
          <span className="block text-lg text-[#000000]">{count(log.health.sent)}</span>
        </div>
        <div className={stat}>
          <span className="block text-[11px] text-[#000000]">بانتظار الإرسال</span>
          <span className="block text-lg text-[#000000]">{count(log.health.pending)}</span>
        </div>
        <div className={stat}>
          <span className="block text-[11px] text-[#000000]">فشل إرسالها</span>
          <span className={log.health.failed ? 'block text-lg text-[#000000]' : 'block text-lg text-[#000000]'}>{count(log.health.failed)}</span>
        </div>
      </div>
      {log.events.length === 0 ? (
        <p className="text-xs text-[#000000] text-center">
          {!log.loaded
            ? tried
              ? 'تعذّر تحميل السجل.'
              : 'جارٍ تحميل السجل...'
            : !t?.serverSide
              ? 'الإرسال من المنصة متوقف، فلا تُرسل الأحداث من الخادم. فعّله من الإعدادات > التتبع لتصل الأحداث.'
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
    </section>
  );
}
