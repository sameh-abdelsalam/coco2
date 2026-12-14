import { ArrowDownRight, ArrowUpRight } from 'lucide-react';

/**
 * How a figure moved from the previous period of the same length (owner, 2026-12-14), as world
 * platforms show it: «+12%» in green when it went the good way, red when the bad way. `lowerIsBetter`
 * for costs and refusals. Nothing when there is no previous figure to compare with.
 */
export function ChangeTag({ now, before, lowerIsBetter = false }: { now: number; before: number | undefined; lowerIsBetter?: boolean }) {
  if (before === undefined || before === 0 || now === before) {
    return <span className="text-[11px] text-[var(--c-muted)]">{before === undefined || before === 0 ? 'لا توجد فترة سابقة للمقارنة' : 'بلا تغيير عن الفترة السابقة'}</span>;
  }
  const pct = Math.round(((now - before) / Math.abs(before)) * 100);
  const up = now > before;
  const good = up !== lowerIsBetter;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[11px] font-bold ${good ? 'text-[var(--c-brand)]' : 'text-rose-700'}`} dir="ltr">
      <Icon className="w-3.5 h-3.5" />
      {pct === 0 ? `${up ? '+' : '-'}<1%` : `${up ? '+' : ''}${pct}%`}
      <span className="font-normal text-[var(--c-muted)] mr-1" dir="rtl">
        عن الفترة السابقة
      </span>
    </span>
  );
}
