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
          <div key={idx} className="bg-white border border-[#DEE0ED] rounded-surface p-5 hover:border-[#C9E825] hover:shadow-md transition-all shadow-xs">
            <div className="flex items-center justify-between text-[#252943]">
              <span className="text-xs font-semibold text-[#252943]">{metric.title}</span>
              <div className="w-9 h-9 rounded-icon bg-[#F1F2F8] flex items-center justify-center text-[#252943]">
                <Icon className="w-4 h-4 text-[#252943]" />
              </div>
            </div>

            <div className="mt-3 flex items-baseline justify-between">
              <span className="text-2xl font-bold text-[#252943]  tracking-tight">{metric.value}</span>
              <div
                className={`flex items-center gap-0.5 text-xs font-bold px-2 py-0.5 rounded-full ${
                  metric.isPositive ? 'text-[#252943] bg-[#F1F2F8] border border-[#3A4EFB]' : 'text-[#252943] bg-[#F1F2F8] border border-[#252943]'
                }`}
              >
                {metric.isPositive ? <ArrowUpRight className="w-3.5 h-3.5 text-[#252943]" /> : <ArrowDownRight className="w-3.5 h-3.5 text-[#252943]" />}
                <span className="">{metric.change}</span>
              </div>
            </div>

            <div className="mt-2 text-[11px] text-[#252943] font-medium">مقارنة ب {metric.timeframe}</div>
          </div>
        );
      })}
    </div>
  );
};
