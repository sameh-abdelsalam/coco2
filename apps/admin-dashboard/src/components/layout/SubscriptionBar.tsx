import React, { useEffect, useState } from 'react';
import { CalendarClock, Lock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { cn } from 'cn';
import { currentUser, refreshSubscription, useSession } from '@/lib/api/session';
import { useLiveTick } from '@/lib/live-areas';

const DAY = 24 * 60 * 60 * 1000;

/** The store's subscription as the dashboard shows it (owner 2026-12-11). */
export interface SubscriptionView {
  /** The free week or the paid period ended unpaid: the dashboard is locked. */
  ended: boolean;
  /** The platform stopped the store: locked too, with no pay button. */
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
  const ended = until <= now;
  const daysLeft = ended ? 0 : Math.ceil((until - now) / DAY);
  if (sub.suspended) return { ended, suspended: true, trial: sub.trial, daysLeft, show: true };
  return { ended, suspended: false, trial: sub.trial, daysLeft, show: ended || sub.trial || daysLeft <= 7 };
}

const daysText = (n: number) => (n === 1 ? 'يوم واحد' : n === 2 ? 'يومان' : n <= 10 ? `${n} أيام` : `${n} يومًا`);

/** The bar above every page: days left in the free week or the period, or that it ended, with the pay button. */
export const SubscriptionBar: React.FC<{ view: SubscriptionView }> = ({ view }) => {
  const navigate = useNavigate();
  if (!view.show) return null;
  const owner = currentUser()?.role === 'owner';
  const text = view.suspended
    ? 'تم إيقاف المتجر من إدارة المنصة. للاستفسار تواصل مع دعم كوكو أوردرز.'
    : view.ended
      ? view.trial
        ? 'انتهت الفترة التجريبية. المتجر متوقف حتى دفع الاشتراك.'
        : 'انتهى الاشتراك. المتجر متوقف حتى دفع الاشتراك.'
      : view.trial
        ? `الفترة التجريبية: باقي ${daysText(view.daysLeft)}`
        : `ينتهي الاشتراك خلال ${daysText(view.daysLeft)}`;
  const Icon = view.ended || view.suspended ? Lock : CalendarClock;
  return (
    <div
      role="status"
      className={cn(
        'flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm border-b',
        view.ended || view.suspended ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-amber-50 border-amber-200 text-amber-800',
      )}
    >
      <span className="flex items-center gap-2 font-medium">
        <Icon className="w-4 h-4 shrink-0" aria-hidden />
        {text}
      </span>
      {view.suspended ? null : owner ? (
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
