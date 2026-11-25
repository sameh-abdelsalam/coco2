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
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 font-['flat-jooza']">
      {metrics.map((metric, idx) => {
        const Icon = getIcon(metric.title);
        return (
          <div
            key={idx}
            className="bg-white border border-[#DCE8DF] rounded-surface p-5 hover:border-[#00A844] hover:shadow-md transition-all shadow-xs"
          >
            <div className="flex items-center justify-between text-slate-600">
              <span className="text-xs font-semibold text-slate-700 font-['flat-jooza']">{metric.title}</span>
              <div className="w-9 h-9 rounded-icon bg-[#EBF7EE] flex items-center justify-center text-[#00A844]">
                <Icon className="w-4 h-4 text-[#00A844]" />
              </div>
            </div>

            <div className="mt-3 flex items-baseline justify-between">
              <span className="text-2xl font-bold text-slate-950  tracking-tight font-['flat-jooza']">
                {metric.value}
              </span>
              <div
                className={`flex items-center gap-0.5 text-xs font-bold px-2 py-0.5 rounded-full ${
                  metric.isPositive 
                    ? 'text-[#007E33] bg-[#EBF7EE] border border-[#BCE4C7]' 
                    : 'text-rose-700 bg-rose-50 border border-rose-200'
                }`}
              >
                {metric.isPositive ? (
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#00A844]" />
                ) : (
                  <ArrowDownRight className="w-3.5 h-3.5 text-rose-500" />
                )}
                <span className="">{metric.change}</span>
              </div>
            </div>

            <div className="mt-2 text-[11px] text-slate-500 font-medium">
              مقارنة ب {metric.timeframe}
            </div>
          </div>
        );
      })}
    </div>
  );
};
