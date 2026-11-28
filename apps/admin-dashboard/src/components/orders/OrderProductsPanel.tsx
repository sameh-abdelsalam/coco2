import { Package, StickyNote } from 'lucide-react';
import type { FullOrder } from '@/types';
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
              <img src={item.image} alt={item.name} className="w-9 h-9 rounded-icon object-cover border border-[#C8C8C8] mx-auto" />
            ) : (
              <div className="w-9 h-9 rounded-icon bg-white border border-[#C8C8C8] flex items-center justify-center mx-auto" aria-hidden="true">
                <Package className="w-4 h-4 text-[#737373]" />
              </div>
            ),
            <span className="font-bold">{item.name}</span>,
            <VariantTag name={item.variant} />,
            <span className="font-bold">{item.quantity}</span>,
            <span className="whitespace-nowrap">{item.unitPrice.toLocaleString('en-US')} {order.currency}</span>,
            <span className="font-bold text-[#0B5E3B] whitespace-nowrap">{(item.unitPrice * item.quantity).toLocaleString('en-US')} {order.currency}</span>,
          ])}
        />
      ) : (
        <p className="py-2 text-[#737373]">لا توجد تفاصيل منتجات</p>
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
