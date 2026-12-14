import React, { useEffect, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { currentUser, refreshSubscription, useSession } from '@/lib/api/session';
import { useLiveTick } from '@/lib/live-areas';

const DAY = 24 * 60 * 60 * 1000;

/** The store's subscription as the dashboard shows it (owner 2026-12-11). */
export interface SubscriptionView {
  /** The free week or the paid period ended unpaid: the closed-store page replaces the dashboard. */
  ended: boolean;
  /** The platform stopped the store: closed too, with no word about the subscription. */
  suspended: boolean;
  trial: boolean;
  /** Whole days left, shown during the free week and the last 7 days of a paid period. */
  daysLeft: number;
  /** The bar is shown. */
  show: boolean;
}

/**
 * Reads the subscription from the session, follows a payment live, and checks the end every
 * minute, so the lock comes on at the end and goes off the moment a payment is confirmed.
 */
export function useSubscription(): SubscriptionView {
  const session = useSession();
  const [now, setNow] = useState(() => Date.now());
  const tick = useLiveTick('subscription');
  useEffect(() => {
    if (tick) void refreshSubscription();
  }, [tick]);
  const sub = session.status === 'signedIn' ? session.user.subscription : undefined;
  const until = sub?.paidUntil ? new Date(sub.paidUntil).getTime() : 0;
  const stopped = !!sub && (!!sub.suspended || until <= now);
  useEffect(() => {
    const t = window.setInterval(() => {
      setNow(Date.now());
      // While stopped, asked again every minute: a restart by the platform, or a payment a team
      // member's dashboard hears no event of, opens it within a minute.
      if (stopped) void refreshSubscription();
    }, 60_000);
    return () => window.clearInterval(t);
  }, [stopped]);
  if (!sub) return { ended: false, suspended: false, trial: false, daysLeft: 0, show: false };
  // An unreadable paid-until date must not read as NaN days left, nor close the store.
  if (Number.isNaN(until)) return { ended: false, suspended: !!sub.suspended, trial: sub.trial, daysLeft: 0, show: false };
  const ended = until <= now;
  const daysLeft = ended ? 0 : Math.ceil((until - now) / DAY);
  if (sub.suspended) return { ended, suspended: true, trial: sub.trial, daysLeft, show: false };
  return { ended, suspended: false, trial: sub.trial, daysLeft, show: !ended && (sub.trial || daysLeft <= 7) };
}

const daysText = (n: number) => (n === 1 ? 'يوم واحد' : n === 2 ? 'يومان' : n <= 10 ? `${n} أيام` : `${n} يومًا`);

/** The bar above every page: the days left in the free week, or in the last 7 days of a paid period, with the pay button. */
export const SubscriptionBar: React.FC<{ view: SubscriptionView }> = ({ view }) => {
  const navigate = useNavigate();
  if (!view.show) return null;
  const owner = currentUser()?.role === 'owner';
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm border-b bg-amber-50 border-amber-200 text-amber-800">
      <span className="flex items-center gap-2 font-medium">
        <CalendarClock className="w-4 h-4 shrink-0" aria-hidden />
        {view.trial ? 'التجربة المجانية' : 'ينتهي الاشتراك قريبًا'}
        <span className="px-2 py-0.5 rounded-badge border border-amber-300 tabular-nums">باقي {daysText(view.daysLeft)}</span>
      </span>
      {owner ? (
        <button
          type="button"
          onClick={() => navigate('/settings/subscription')}
          className="motion-micro motion-press inline-flex items-center px-3 py-1.5 rounded-control bg-[var(--c-brand)] hover:bg-[var(--c-brand-hover)] text-[var(--c-on-brand)] text-xs font-medium cursor-pointer"
        >
          ادفع الاشتراك
        </button>
      ) : (
        <span className="text-xs">لدفع الاشتراك تواصل مع مالك المتجر.</span>
      )}
    </div>
  );
};
