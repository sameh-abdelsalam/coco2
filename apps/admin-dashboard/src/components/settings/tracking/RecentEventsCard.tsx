import { Collapse } from '@/components/ui/collapse';
import { useState } from 'react';
import { CheckCircle2, ChevronDown, XCircle } from 'lucide-react';
import { cn } from 'cn';
import { RECENT_TRACKING_EVENTS, type AdPlatform } from '@/lib/settings-store';
import { SettingsCard } from '../SettingsCard';
import { PLATFORMS, PLATFORM_NAME } from './tracking-config';

/** Latest server events; failed events link directly to the affected platform settings. */
export function RecentEventsCard({ onFixPlatform }: { onFixPlatform: (platform: AdPlatform) => void }) {
  const [openEvent, setOpenEvent] = useState<string | null>(null);
  return (
    <SettingsCard title={`آخر الأحداث المرسلة من المنصة (${PLATFORM_NAME})`} hint="للتأكد من أن الربط يعمل. إذا وجدت «فشل» فافتح تفاصيل الخطأ.">
      <div className="rounded-container border border-[#C8C8C8] overflow-hidden divide-y divide-[#C8C8C8]">
        {RECENT_TRACKING_EVENTS.map((e) => {
          const p = PLATFORMS.find((x) => x.key === e.platform)!;
          const open = openEvent === e.id;
          return (
            <div key={e.id} className={cn(open && 'bg-rose-50/60')}>
              <div className="grid grid-cols-[2rem_1fr_1fr_1fr_auto] gap-3 items-center px-3 py-2 text-xs">
                <span>{p.icon}</span>
                <span className="font-bold font-mono text-[#333333]" dir="ltr">
                  {e.event}
                </span>
                <span className="font-mono text-[#555555]">{e.orderNumber ?? '-'}</span>
                <span className="text-[#555555]">{new Date(e.at).toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>
                {e.ok ? (
                  <span className="inline-flex items-center gap-1 font-bold text-[#0B5E3B]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    نجح
                  </span>
                ) : (
                  <button type="button" onClick={() => setOpenEvent(open ? null : e.id)} aria-expanded={open} className="inline-flex items-center gap-1 font-bold text-rose-600 cursor-pointer">
                    <XCircle className="w-3.5 h-3.5" />
                    فشل
                    <ChevronDown className={cn('w-3.5 h-3.5 transition-transform duration-200', open && 'rotate-180')} />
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
