import { useMemo } from 'react';
import type { FullOrder } from '@/types';
import { formatMoney } from '@/lib/money';
import { SettingsCard } from '../SettingsCard';

const SOURCE_LABELS: Record<string, string> = { meta: 'ميتا', tiktok: 'تيك توك', google: 'جوجل', whatsapp: 'واتساب', direct: 'مباشر', snapchat: 'سناب شات' };

/** Card 6: all orders grouped by source, most orders first, with a bar relative to the top source. */
export function OrderSourcesCard({ orders }: { orders: FullOrder[] }) {
  const rows = useMemo(() => {
    const map = new Map<string, { count: number; value: number }>();
    orders.forEach((o) => {
      const r = map.get(o.source) ?? { count: 0, value: 0 };
      map.set(o.source, { count: r.count + 1, value: r.value + o.total });
    });
    return [...map.entries()].map(([k, v]) => ({ key: k, label: SOURCE_LABELS[k] ?? k, ...v })).sort((a, b) => b.count - a.count);
  }, [orders]);
  const maxCount = Math.max(1, ...rows.map((r) => r.count));

  return (
    <SettingsCard title="من أين جاءت الطلبات؟" hint="طلبات المتجر حسب مصدر العميل (UTM أو الموقع الذي جاء منه، أو مباشر).">
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.key} className="grid grid-cols-[6rem_1fr_6rem] gap-3 items-center text-xs">
            <span className="font-bold text-[#333333]">{r.label}</span>
            <div className="h-2.5 rounded-full bg-[#EEEBFF] overflow-hidden">
              <div className="h-full w-full bg-[#3A0CF0] origin-right" style={{ transform: `scaleX(${r.count / maxCount})` }} />
            </div>
            <span className="text-[#555555] text-left" dir="ltr">
              {r.count} · {formatMoney(Math.round(r.value))}
            </span>
          </div>
        ))}
      </div>
    </SettingsCard>
  );
}
