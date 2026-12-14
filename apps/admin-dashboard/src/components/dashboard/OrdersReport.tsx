import { ClipboardCheck, ListChecks } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Stat } from '@/components/common/ModulePage';
import type { Overview } from '@/lib/api/reports-api';
import { ReportTable } from './ReportTable';

const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : 'لا يوجد');

/** Where the period's orders are now, and how the confirmation went (owner, 2026-12-14). */
export function OrdersReport({ o }: { o: Overview }) {
  const stages: [string, number][] = [
    ['بانتظار التأكيد', o.new],
    ['مؤكد', o.confirmed],
    ['قيد التجهيز', o.processing],
    ['مع شركة الشحن', o.shipped],
    ['استلمها العملاء', o.delivered - o.returned],
    ['مرتجع أو استبدال', o.returned],
    ['رفض الاستلام', o.refused],
    ['ملغي قبل الشحن', o.cancelled],
    ['مفقود أو تالف في الشحن', o.lost],
  ];
  return (
    <>
      <Card icon={ListChecks} title="أين طلبات الفترة الآن" description="كل طلب أُنشئ في الفترة وحالته الآن، ونسبته من كل الطلبات.">
        <ReportTable headers={['الحالة', 'الطلبات', 'من كل الطلبات']} rows={[...stages.map(([name, n]) => [name, n, pct(n, o.orders)]), ['كل الطلبات', o.orders, '100%']]} />
      </Card>
      <Card icon={ClipboardCheck} title="التأكيد" description="طلبات التأكيد المرسلة عبر واتساب، ومن أكّد منها، والطلبات التي تأكدت تلقائيًا لعملاء موثوقين.">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          <Stat label="طلبات تأكيد مرسلة" value={o.whatsappSent} />
          <Stat label="أكّدها العملاء" value={o.whatsappConfirmed} tone="text-[var(--c-brand)]" />
          <Stat label="نسبة التأكيد" value={pct(o.whatsappConfirmed, o.whatsappSent)} />
          <Stat label="تأكيد تلقائي" value={o.autoConfirmed} />
        </div>
      </Card>
    </>
  );
}
