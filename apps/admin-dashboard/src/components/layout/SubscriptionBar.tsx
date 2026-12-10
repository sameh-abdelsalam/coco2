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
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const sub = session.status === 'signedIn' ? session.user.subscription : undefined;
  if (!sub) return { ended: false, trial: false, daysLeft: 0, show: false };
  const until = sub.paidUntil ? new Date(sub.paidUntil).getTime() : 0;
  const ended = until <= now;
  const daysLeft = ended ? 0 : Math.ceil((until - now) / DAY);
  return { ended, trial: sub.trial, daysLeft, show: ended || sub.trial || daysLeft <= 7 };
}

const daysText = (n: number) => (n === 1 ? 'يوم واحد' : n === 2 ? 'يومان' : `${n} أيام`);

/** The bar above every page: days left in the free week or the period, or that it ended, with the pay button. */
export const SubscriptionBar: React.FC<{ view: SubscriptionView }> = ({ view }) => {
  const navigate = useNavigate();
  if (!view.show) return null;
  const owner = currentUser()?.role === 'owner';
  const text = view.ended
    ? view.trial
      ? 'انتهت الفترة التجريبية. المتجر متوقف حتى دفع الاشتراك.'
      : 'انتهى الاشتراك. المتجر متوقف حتى دفع الاشتراك.'
    : view.trial
      ? `الفترة التجريبية: باقي ${daysText(view.daysLeft)}`
      : `ينتهي الاشتراك خلال ${daysText(view.daysLeft)}`;
  const Icon = view.ended ? Lock : CalendarClock;
  return (
    <div
      role="status"
      className={cn(
        'flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm border-b',
        view.ended ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-amber-50 border-amber-200 text-amber-800',
      )}
    >
      <span className="flex items-center gap-2 font-medium">
        <Icon className="w-4 h-4 shrink-0" aria-hidden />
        {text}
      </span>
      {owner ? (
        <button
          type="button"
          onClick={() => navigate('/settings/subscription')}
          className="motion-micro motion-press inline-flex items-center px-3 py-1.5 rounded-control bg-[#0F9D58] hover:bg-[#0B5E3B] text-white text-xs font-medium cursor-pointer"
        >
          ادفع الاشتراك
        </button>
      ) : (
        <span className="text-xs">لدفع الاشتراك تواصل مع مالك المتجر.</span>
      )}
    </div>
  );
};
