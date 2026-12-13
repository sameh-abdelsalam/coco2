import { useState } from 'react';
import { Download, FileDown } from 'lucide-react';
import { exportToCsv } from '@/components/data-table/export-csv';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { loadSources } from '@/lib/api/ads-api';
import { errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';
import { Card } from '@/components/ui/card';
import { sourceLabel } from './tracking-config';
import { apiDay } from './use-ad-sources';

/** Downloads the last 7 days by source, counted on the server when the button is pressed. */
export function WeeklyReportCard() {
  const [loading, setLoading] = useState(false);
  const download = async () => {
    setLoading(true);
    try {
      const to = new Date();
      const from = new Date(to.getTime() - 6 * 86_400_000);
      const rows = await loadSources(apiDay(from), apiDay(to));
      exportToCsv(
        rows,
        [
          { header: 'المصدر', value: (r) => sourceLabel(r.source) },
          { header: 'الطلبات', value: (r) => r.orders },
          { header: 'قيمة الطلبات', value: (r) => r.revenue },
          { header: 'المسلّم', value: (r) => r.delivered },
          { header: 'الصافي بعد المرتجعات', value: (r) => r.kept },
        ],
        'ads-weekly-report',
      );
    } catch (e) {
      notify.error('تعذّر تنزيل التقرير', { description: errorMessage(e) });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card icon={FileDown} title="التقرير الأسبوعي" description="نزّل ملخص آخر 7 أيام حسب المصدر في أي وقت.">
      <button
        type="button"
        onClick={() => void download()}
        disabled={loading}
        className="motion-micro motion-press inline-flex items-center gap-2 rounded-control bg-[var(--c-brand)] px-4 py-2.5 text-sm font-bold text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] cursor-pointer disabled:opacity-60"
      >
        {loading ? <DotsSpinner className="text-white" /> : <Download className="w-4 h-4" />}
        تنزيل تقرير الأسبوع
      </button>
    </Card>
  );
}
