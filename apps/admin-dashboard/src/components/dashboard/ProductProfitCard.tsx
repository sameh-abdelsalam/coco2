import { PackageSearch } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { ReportTable } from './ReportTable';
import type { ProductProfit } from '@/lib/api/reports-api';
import { ReportEmpty } from './ReportEmpty';
import { formatMoney } from '@/lib/money';

/** Which products earn and which lose (owner, 2026-12-04): pieces kept, sales, cost and the margin of each. */
export function ProductProfitCard({ products }: { products: ProductProfit[] }) {
  return (
    <Card icon={PackageSearch} title="مكسب كل منتج" description="القطع التي بقيت مع العملاء، وسعر بيعها، وتكلفتها، والفرق قبل الشحن والرسوم والإعلانات.">
      {products.length === 0 ? (
        <ReportEmpty text="لم تصل منتجات إلى العملاء في هذه الفترة بعد." />
      ) : (
        <ReportTable
          headers={['المنتج', 'القطع', 'المبيعات', 'التكلفة', 'المكسب']}
          rows={products.map((p) => [
            p.name,
            p.quantity,
            formatMoney(p.sales),
            p.missingCost ? 'بلا تكلفة' : formatMoney(p.cost),
            p.missingCost ? 'غير معروف' : <span className={p.margin >= 0 ? 'text-[var(--c-brand)] font-bold' : 'text-rose-700 font-bold'}>{formatMoney(p.margin)}</span>,
          ])}
        />
      )}
    </Card>
  );
}
