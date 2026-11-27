import { Download } from 'lucide-react';
import type { FullOrder } from '@/types';
import { exportToCsv } from '@/components/data-table/export-csv';
import { SettingsCard } from '../SettingsCard';

/** Downloads the current dashboard snapshot; the scheduled weekly delivery is documented for the backend phase. */
export function WeeklyReportCard({ orders }: { orders: FullOrder[] }) {
  const download = () => exportToCsv(orders, [
    { header: 'رقم الطلب', value: (order) => order.orderNumber },
    { header: 'المصدر', value: (order) => order.sourceLabel },
    { header: 'قيمة الطلب', value: (order) => order.total },
    { header: 'حالة التوصيل', value: (order) => order.deliveryStatusLabel },
  ], 'ads-weekly-report');

  return (
    <SettingsCard title="التقرير الأسبوعي" hint="نزّل ملخصًا للطلبات حسب المصدر الآن. وسيصل التقرير الكامل تلقائيًا بعد تشغيل الخلفية.">
      <button type="button" onClick={download} className="motion-micro motion-press inline-flex items-center gap-2 rounded-control bg-[#E60000] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#BD0000] cursor-pointer">
        <Download className="w-4 h-4" />
        تنزيل تقرير الأسبوع
      </button>
    </SettingsCard>
  );
}
