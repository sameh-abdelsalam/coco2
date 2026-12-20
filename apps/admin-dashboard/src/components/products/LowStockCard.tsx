import { PackageSearch } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Field, SectionActions, inputCls, integerDigits } from '@/components/common/form';
import { useSettingsDraft } from '@/lib/settings-draft';

/** The stock alert (`orderFlow.lowStockAt`, read by catalog/stock_log.go). */
export function LowStockCard() {
  const { draft, setDraft, partOf } = useSettingsDraft();
  return (
    <Card
      icon={PackageSearch}
      title="تنبيه المخزون"
      description="يصلك تنبيه في الجرس عندما يصل مخزون أي منتج إلى هذا العدد، وتنبيه آخر عندما ينفد. كل حركة مخزون تظهر في صفحة المنتج."
    >
      <Field label="التنبيه عند بقاء" hint="اكتب 0 لإيقاف تنبيه المخزون المنخفض (يبقى تنبيه نفاد المخزون)." className="max-w-xs">
        <div className="relative">
          <input
            value={String(draft.orderFlow.lowStockAt ?? 3)}
            onChange={(e) => setDraft((d) => ({ ...d, orderFlow: { ...d.orderFlow, lowStockAt: Number(integerDigits(e.target.value)) || 0 } }))}
            inputMode="numeric"
            className={`${inputCls} pl-12`}
          />
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[var(--c-text-2)]">قطع</span>
        </div>
      </Field>
      <SectionActions saveLabel="حفظ تنبيه المخزون" section={partOf('orderFlow')('stock', ['lowStockAt'])} />
    </Card>
  );
}
