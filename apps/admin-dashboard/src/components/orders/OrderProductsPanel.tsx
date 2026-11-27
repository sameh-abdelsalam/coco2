import { Package } from 'lucide-react';
import type { FullOrder } from '@/types';
import { VariantTag } from '@/components/data-table';

const PRODUCT_COLUMNS = ['الصورة', 'المنتج', 'المتغير', 'الكمية', 'سعر القطعة', 'الإجمالي'];
const GRID = 'grid grid-cols-[4rem_2fr_1fr_1fr_1fr_1fr] gap-x-4';

/**
 * Products of an order: one line per item, then the order notes below the list. In the table the
 * notes are centered like every accordion; on the order page (`notesRight`) they sit on the right.
 */
export function OrderProductsPanel({ order, notesRight }: { order: FullOrder; notesRight?: boolean }) {
  return (
    <div className="motion-enter w-full text-xs text-center">
      {/* Same layout as the other accordions: labels on top, values below, spread over the full width */}
      <div className={`${GRID} text-[12.5px] text-[#555555] pb-2 mb-1 border-b border-[#E60000]/30`}>
        {PRODUCT_COLUMNS.map((h) => (
          <span key={h} className="whitespace-nowrap">{h}</span>
        ))}
      </div>
      {(order.items ?? []).map((item, i) => (
        <div key={i} className={`${GRID} items-center py-1.5 border-b border-[#E60000]/15 last:border-b-0`}>
          {item.image ? (
            <img src={item.image} alt={item.name} className="w-9 h-9 rounded-icon object-cover border border-[#E6E6E6] mx-auto" />
          ) : (
            <div className="w-9 h-9 rounded-icon bg-white border border-[#E6E6E6] flex items-center justify-center mx-auto" aria-hidden="true">
              <Package className="w-4 h-4 text-[#737373]" />
            </div>
          )}
          <span className="font-bold text-[#333333] break-words">{item.name}</span>
          <VariantTag name={item.variant} />
          <span className="font-bold text-[#333333]">{item.quantity}</span>
          <span className="text-[#333333] whitespace-nowrap">{item.unitPrice.toLocaleString('en-US')} {order.currency}</span>
          <span className="font-bold text-[#BD0000] whitespace-nowrap">{(item.unitPrice * item.quantity).toLocaleString('en-US')} {order.currency}</span>
        </div>
      ))}
      {!order.items?.length && <p className="py-2 text-[#737373]">لا توجد تفاصيل منتجات</p>}
      {/* Notes sit under the product list, not inside its grid */}
      <div className={notesRight ? 'mt-3 text-right' : 'mt-3'}>
        <span className="block text-[12.5px] text-[#555555] pb-1.5 mb-1.5 border-b border-[#E60000]/30">ملاحظات الطلب</span>
        <p className="mt-0.5 font-bold text-[#333333] whitespace-pre-line break-words">
          {order.notes || <span className="font-normal text-[#737373]">لا توجد ملاحظات</span>}
        </p>
      </div>
    </div>
  );
}
