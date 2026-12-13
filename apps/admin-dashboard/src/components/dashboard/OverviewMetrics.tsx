import React from 'react';
import { DollarSign, ShoppingCart, Users, Zap, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import type { MetricCard } from '../../types';

interface OverviewMetricsProps {
  metrics: MetricCard[];
}

export const OverviewMetrics: React.FC<OverviewMetricsProps> = ({ metrics }) => {
  const getIcon = (title: string) => {
    if (title.includes('المبيعات')) return DollarSign;
    if (title.includes('الطلبات')) return ShoppingCart;
    if (title.includes('المتسوقين')) return Users;
    return Zap;
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
      {metrics.map((metric, idx) => {
        const Icon = getIcon(metric.title);
        return (
          <div key={idx} className="bg-[var(--c-surface)] border border-[var(--c-line)] rounded-surface p-5 hover:border-[var(--c-brand)] hover:shadow-md transition-all shadow-xs">
            <div className="flex items-center justify-between text-slate-600">
              <span className="text-xs font-semibold text-slate-700">{metric.title}</span>
              <div className="w-9 h-9 rounded-icon bg-[var(--c-brand-soft)] flex items-center justify-center text-[var(--c-brand)]">
                <Icon className="w-4 h-4 text-[var(--c-brand)]" />
              </div>
            </div>

            <div className="mt-3 flex items-baseline justify-between">
              <span className="text-2xl font-bold text-slate-950  tracking-tight">{metric.value}</span>
              <div
                className={`flex items-center gap-0.5 text-xs font-bold px-2 py-0.5 rounded-badge ${
                  metric.isPositive ? 'text-[var(--c-brand)] bg-[var(--c-brand-soft)] border border-[var(--c-line)]' : 'text-rose-700 bg-rose-50 border border-rose-200'
                }`}
              >
                {metric.isPositive ? <ArrowUpRight className="w-3.5 h-3.5 text-[var(--c-brand)]" /> : <ArrowDownRight className="w-3.5 h-3.5 text-rose-500" />}
                <span className="">{metric.change}</span>
              </div>
            </div>

            <div className="mt-2 text-[11px] text-slate-500 font-medium">الفترة: {metric.timeframe}</div>
          </div>
        );
      })}
    </div>
  );
};
