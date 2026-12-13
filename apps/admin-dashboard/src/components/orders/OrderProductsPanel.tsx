import { Package, StickyNote } from 'lucide-react';
import type { FullOrder } from '@/types';
import { formatMoney } from '@/lib/money';
import { DetailsTable, StatusNote, VariantTag } from '@/components/data-table';

const PRODUCT_COLUMNS = ['الصورة', 'المنتج', 'المتغير', 'الكمية', 'سعر القطعة', 'الإجمالي'];

/**
 * Products of an order: one line per item, then the order notes below the list, as a colored
 * note on the right (owner, 2026-11-28).
 */
export function OrderProductsPanel({ order }: { order: FullOrder }) {
  return (
    <div className="w-full text-xs text-center">
      {order.items?.length ? (
        <DetailsTable
          headers={PRODUCT_COLUMNS}
          rows={order.items.map((item) => [
            item.image ? (
              <img src={item.image} alt={item.name} className="w-9 h-9 rounded-icon object-cover border border-[var(--c-line)] mx-auto" />
            ) : (
              <div className="w-9 h-9 rounded-icon bg-[var(--c-surface)] border border-[var(--c-line)] flex items-center justify-center mx-auto" aria-hidden="true">
                <Package className="w-4 h-4 text-[var(--c-muted)]" />
              </div>
            ),
            <span className="font-bold">{item.name}</span>,
            <VariantTag name={item.variant} />,
            <span className="font-bold">{item.quantity}</span>,
            <span className="whitespace-nowrap">{formatMoney(item.unitPrice)}</span>,
            <span className="font-bold text-[var(--c-brand)] whitespace-nowrap">{formatMoney(item.unitPrice * item.quantity)}</span>,
          ])}
        />
      ) : (
        <p className="py-2 text-[var(--c-muted)]">لا توجد تفاصيل منتجات</p>
      )}
      {/* Notes sit under the product list, not inside its grid */}
      <div className="mt-3">
        {order.notes?.trim() ? (
          <StatusNote tone="waiting" icon={StickyNote} text={`ملاحظات الطلب: ${order.notes.trim()}`} />
        ) : (
          <StatusNote tone="neutral" icon={StickyNote} text="لا توجد ملاحظات على هذا الطلب." />
        )}
      </div>
    </div>
  );
}
