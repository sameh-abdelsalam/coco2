import { Package, StickyNote } from 'lucide-react';
import type { FullOrder } from '@/types';
import { StatusNote, VariantTag } from '@/components/data-table';

const PRODUCT_COLUMNS = ['الصورة', 'المنتج', 'المتغير', 'الكمية', 'سعر القطعة', 'الإجمالي'];
const GRID = 'grid grid-cols-[4rem_2fr_1fr_1fr_1fr_1fr] gap-x-4';

/**
 * Products of an order: one line per item, then the order notes below the list, as a colored
 * note on the right (owner, 2026-11-28).
 */
export function OrderProductsPanel({ order }: { order: FullOrder }) {
  return (
    <div className="motion-enter w-full text-xs text-center">
      {/* Same layout as the other accordions: labels on top, values below, spread over the full width */}
      <div className={`${GRID} text-[11px] text-[#555555] pb-2 mb-1 border-b border-[#0F9D58]/30`}>
        {PRODUCT_COLUMNS.map((h) => (
          <span key={h} className="whitespace-nowrap">{h}</span>
        ))}
      </div>
      {(order.items ?? []).map((item, i) => (
        <div key={i} className={`${GRID} items-center py-1.5 border-b border-[#0F9D58]/15 last:border-b-0`}>
          {item.image ? (
            <img src={item.image} alt={item.name} className="w-9 h-9 rounded-icon object-cover border border-[#C8C8C8] mx-auto" />
          ) : (
            <div className="w-9 h-9 rounded-icon bg-white border border-[#C8C8C8] flex items-center justify-center mx-auto" aria-hidden="true">
              <Package className="w-4 h-4 text-[#737373]" />
            </div>
          )}
          <span className="font-bold text-[#333333] break-words">{item.name}</span>
          <VariantTag name={item.variant} />
          <span className="font-bold text-[#333333]">{item.quantity}</span>
          <span className="text-[#333333] whitespace-nowrap">{item.unitPrice.toLocaleString('en-US')} {order.currency}</span>
          <span className="font-bold text-[#0B5E3B] whitespace-nowrap">{(item.unitPrice * item.quantity).toLocaleString('en-US')} {order.currency}</span>
        </div>
      ))}
      {!order.items?.length && <p className="py-2 text-[#737373]">لا توجد تفاصيل منتجات</p>}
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
