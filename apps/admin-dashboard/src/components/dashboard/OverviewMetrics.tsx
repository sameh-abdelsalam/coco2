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
          <div key={idx} className="bg-white border border-[#D4D4D4] rounded-surface p-5 hover:border-[#1ED760] hover:shadow-md transition-all shadow-xs">
            <div className="flex items-center justify-between text-[#000000]">
              <span className="text-xs font-semibold text-[#000000]">{metric.title}</span>
              <div className="w-9 h-9 rounded-icon bg-[#F2F2F2] flex items-center justify-center text-[#000000]">
                <Icon className="w-4 h-4 text-[#000000]" />
              </div>
            </div>

            <div className="mt-3 flex items-baseline justify-between">
              <span className="text-2xl font-bold text-[#000000]  tracking-tight">{metric.value}</span>
              <div
                className={`flex items-center gap-0.5 text-xs font-bold px-2 py-0.5 rounded-full ${
                  metric.isPositive ? 'text-[#000000] bg-[#F2F2F2] border border-[#1DB954]' : 'text-[#000000] bg-[#F2F2F2] border border-[#000000]'
                }`}
              >
                {metric.isPositive ? <ArrowUpRight className="w-3.5 h-3.5 text-[#000000]" /> : <ArrowDownRight className="w-3.5 h-3.5 text-[#000000]" />}
                <span className="">{metric.change}</span>
              </div>
            </div>

            <div className="mt-2 text-[11px] text-[#000000] font-medium">مقارنة ب {metric.timeframe}</div>
          </div>
        );
      })}
    </div>
  );
};
