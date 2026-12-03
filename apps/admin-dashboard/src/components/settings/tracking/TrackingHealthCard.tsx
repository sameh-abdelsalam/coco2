import { useMemo } from 'react';
import { AlertTriangle } from 'lucide-react';
import { StatusPill } from '@/components/common/StatusPill';
import { SettingsCard } from '../SettingsCard';
import { useAdLog } from '@/lib/api/ads-api';
import { RECENT_EVENTS_FAILURE_ISSUE, trackingIssues, type Tracking } from './tracking-config';

/** Lists tracking issues and sends event failures straight to their detailed report. */
export function TrackingHealthCard({ t, onOpenRecentEvents }: { t: Tracking; onOpenRecentEvents: () => void }) {
  const { health } = useAdLog();
  const issues = useMemo(() => trackingIssues(t, health.failed), [t, health.failed]);
  return (
    <SettingsCard title="صحة التتبع" aside={<StatusPill ok={issues.length === 0} okText="التتبع سليم" badText={`${issues.length} مشكلة`} />}>
      {issues.length === 0 ? (
        <p className="text-xs text-[#252943] font-bold">كل شيء يعمل كما ينبغي.</p>
      ) : (
        <>
          <p className="text-xs font-bold text-[#252943]">هناك مشكلة في التتبع تحتاج إلى إجراء:</p>
          <ul className="space-y-1.5">
            {issues.map((i) => (
              <li key={i} className="flex items-start gap-2 text-xs text-[#252943]">
                <AlertTriangle className="w-4 h-4 text-[#252943] shrink-0" />
                {i === RECENT_EVENTS_FAILURE_ISSUE ? (
                  <>
                    <span>{i}</span>
                    <button
                      type="button"
                      onClick={onOpenRecentEvents}
                      className="motion-micro font-bold text-[#252943] underline underline-offset-2 hover:text-[#252943] cursor-pointer"
                    >
                      فتح آخر الأحداث
                    </button>
                  </>
                ) : (
                  i
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </SettingsCard>
  );
}
