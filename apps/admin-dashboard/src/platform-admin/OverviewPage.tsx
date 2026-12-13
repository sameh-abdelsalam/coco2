import { useEffect, useState } from 'react';
import { BadgeCheck, Ban, CalendarClock, Clock, CreditCard, Store, TrendingUp, Wallet, type LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { formatMoney } from '@/lib/money';
import { platformApi, type Overview } from './api';
import { usePlatformLive } from './use-list';

const fmt = (n: number) => n.toLocaleString('en-US');

const Tile: React.FC<{ icon: LucideIcon; label: string; value: string; onClick?: () => void }> = ({ icon: Icon, label, value, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={!onClick}
    className="motion-micro flex items-center gap-3 p-3 rounded-container border border-[var(--c-line)] bg-[var(--c-surface)] text-right enabled:hover:border-[var(--c-brand)] enabled:cursor-pointer"
  >
    <span className="flex items-center justify-center w-10 h-10 shrink-0 rounded-control bg-[var(--c-brand-soft)] text-[var(--c-brand)]">
      <Icon className="w-5 h-5" />
    </span>
    <span className="min-w-0">
      <span className="block text-xs text-[var(--c-text-2)]">{label}</span>
      <span className="block text-xl font-medium text-[var(--c-text)] tabular-nums">{value}</span>
    </span>
  </button>
);

/** The panel's first page: stores and subscription money at a glance. */
export function OverviewPage({ onOpen }: { onOpen: (page: 'stores' | 'payments') => void }) {
  const [o, setO] = useState<Overview | null>(null);
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(0);
  const live = usePlatformLive();
  useEffect(() => {
    platformApi.overview().then(setO, () => setFailed(true));
  }, [live, again]);

  if (!o)
    return (
      <div className="flex flex-wrap items-center justify-center gap-2 py-16 text-sm text-[var(--c-text-2)]">
        {failed ? (
          <>
            <span>تعذر تحميل البيانات.</span>
            <button type="button" onClick={() => (setFailed(false), setAgain((n) => n + 1))} className="motion-micro text-xs font-bold text-[var(--c-brand)] cursor-pointer">
              حاول مرة أخرى
            </button>
          </>
        ) : (
          <DotsSpinner className="text-[var(--c-brand)]" />
        )}
      </div>
    );

  return (
    <div className="motion-stagger space-y-3">
      <Card icon={Store} title="المتاجر" description="عدد المتاجر على المنصة وحالة اشتراكها.">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-2.5">
          <Tile icon={Store} label="كل المتاجر" value={fmt(o.stores)} onClick={() => onOpen('stores')} />
          <Tile icon={BadgeCheck} label="مشتركة الآن" value={fmt(o.subscribed)} onClick={() => onOpen('stores')} />
          <Tile icon={CalendarClock} label="ينتهي اشتراكها خلال 30 يومًا" value={fmt(o.endingIn30)} />
          <Tile icon={TrendingUp} label="جديدة هذا الشهر" value={fmt(o.newThisMonth)} />
          <Tile icon={Ban} label="موقوفة" value={fmt(o.suspended)} onClick={() => onOpen('stores')} />
        </div>
      </Card>
      <Card icon={Wallet} title="مبالغ الاشتراك" description="ما دُفع من اشتراكات عبر EasyKash، بتوقيت القاهرة.">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-2.5">
          <Tile icon={Wallet} label="هذا الشهر" value={formatMoney(o.paidThisMonth)} onClick={() => onOpen('payments')} />
          <Tile icon={Wallet} label="هذه السنة" value={formatMoney(o.paidThisYear)} onClick={() => onOpen('payments')} />
          <Tile icon={Wallet} label="الإجمالي" value={formatMoney(o.paidTotal)} onClick={() => onOpen('payments')} />
          <Tile icon={Clock} label="دفعات بانتظار الإتمام" value={fmt(o.pending)} onClick={() => onOpen('payments')} />
          <Tile icon={CreditCard} label="سعر باقة 9 شهور" value={formatMoney(o.price)} />
        </div>
      </Card>
    </div>
  );
}
