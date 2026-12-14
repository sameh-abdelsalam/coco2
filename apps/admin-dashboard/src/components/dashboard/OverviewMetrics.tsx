import React from 'react';
import { Gauge } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Stat } from '@/components/common/ModulePage';
import type { MetricCard } from '../../types';

/** The four home figures as one card of tiles (owner, 2026-12-14): the same tile as every report. */
export const OverviewMetrics: React.FC<{ metrics: MetricCard[]; periodLabel: string }> = ({ metrics, periodLabel }) => (
  <Card icon={Gauge} title="مؤشرات الفترة" description={`أهم أرقام ${periodLabel}، وما يحتاج تدخّلك الآن.`}>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
      {metrics.map((m) => (
        <Stat key={m.title} label={m.title} value={m.value} sub={m.change} tone={m.isPositive ? undefined : 'text-rose-700'} />
      ))}
    </div>
  </Card>
);
