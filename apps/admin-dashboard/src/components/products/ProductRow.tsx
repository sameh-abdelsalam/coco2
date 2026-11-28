import React from 'react';
import { ChevronDown, Eye, Pencil, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import { SelectionCheckbox, selectedRowClass, VariantTag, AccordionRow } from '@/components/data-table';
import { RecordNo } from '@/components/data-table/record-no';
import { STOCK_TEXT_COLOR, productStock, stockStatusOf, type Product } from '@/lib/products-data';
import { formatMoney as money } from '@/lib/money';
import { PriceCell, ProductThumb } from './ProductCells';

type Props = {
  p: Product;
  selected: boolean;
  onSelect: () => void;
  expanded: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onView: () => void;
  onDelete: () => void;
};

/** One product row and, when open, its variants accordion. */
export const ProductRow: React.FC<Props> = ({ p, selected, onSelect, expanded, onToggle, onEdit, onView, onDelete }) => {
  const stock = productStock(p);
  const status = stockStatusOf(stock);
  return (
    <React.Fragment>
      <tr
        aria-selected={selected}
        className={cn(
          'transition-colors group cursor-default',
          selected
            ? selectedRowClass
            : expanded
              ? 'bg-[#EAEFFF] [&>td:first-child]:shadow-[inset_-3px_0_0_#1E45FB]'
              : '',
        )}
      >
        <td className="py-3 px-1 text-center align-middle">
          <SelectionCheckbox state={selected} onChange={onSelect} label={`تحديد ${p.name}`} />
        </td>
        <td className="py-2 px-1.5 align-middle">
          <ProductThumb src={p.image} alt={p.name} />
        </td>
        <td className="py-3 px-1.5 align-middle font-bold text-[#333333]">{p.name}<RecordNo number={p.number} /></td>
        <td className="py-3 px-1.5 align-middle font-mono text-[12.5px] text-[#555555] whitespace-nowrap">{p.code}</td>
        <td className="py-3 px-1.5 align-middle text-[#333333]">{p.category}</td>
        <td className="py-3 px-1.5 align-middle whitespace-nowrap"><PriceCell p={p} /></td>
        <td className={cn('py-3 px-1.5 align-middle font-bold whitespace-nowrap', STOCK_TEXT_COLOR[status])}>
          {status === 'out_of_stock' ? 'نفد المخزون' : `${stock} قطعة`}
        </td>
        <td className="py-3 px-1 align-middle whitespace-nowrap">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={expanded}
            aria-controls={'variants-' + p.id}
            title="عرض المتغيرات"
            className="motion-micro inline-flex items-center gap-1 px-1.5 py-0.5 rounded-control cursor-pointer"
          >
            <span className="font-bold text-[#333333]">{p.variants.length} متغيرات</span>
            <ChevronDown className={cn('w-3.5 h-3.5 text-[#555555] shrink-0 transition-transform duration-200', expanded && 'rotate-180 text-[#1E45FB]')} />
          </button>
        </td>
        <td className="py-3 px-2 text-center align-middle whitespace-nowrap">
          <div className="inline-flex items-center justify-center gap-1">
            <button
              type="button"
              onClick={onEdit}
              title="تعديل المنتج"
              aria-label={`تعديل ${p.name}`}
              className="motion-micro p-1.5 rounded-icon bg-white text-[#333333] border border-[#E6E6E6] cursor-pointer shrink-0"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onView}
              title="معاينة المنتج"
              aria-label={`معاينة ${p.name}`}
              className="motion-micro p-1.5 rounded-icon bg-white text-[#333333] border border-[#E6E6E6] cursor-pointer shrink-0"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onDelete}
              title="حذف المنتج"
              aria-label={`حذف ${p.name}`}
              className="motion-micro p-1.5 rounded-icon bg-white text-rose-600 border border-rose-200 cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </td>
      </tr>

      <AccordionRow open={expanded} colSpan={9} id={'variants-' + p.id} className="bg-[#F5F7FF] [&>td]:shadow-[inset_-3px_0_0_#1E45FB]">
        {/* w-0 + min-w-full: the details never widen the table columns */}
        <div className="w-0 min-w-full">
          <div className="motion-enter w-full text-xs text-center">
            <div className="grid grid-cols-[4rem_2fr_2fr_1fr_1fr_1fr] gap-x-4 text-[12.5px] text-[#555555] pb-2 mb-1 border-b border-[#1E45FB]/30">
              {['الصورة', 'المتغير', 'الكود (SKU)', 'سعر البيع', 'سعر الشراء', 'المخزون'].map((h) => (
                <span key={h} className="whitespace-nowrap">{h}</span>
              ))}
            </div>
            {p.variants.map((x) => {
              const vs = stockStatusOf(x.stock);
              return (
                <div key={x.id} className="grid grid-cols-[4rem_2fr_2fr_1fr_1fr_1fr] gap-x-4 items-center py-1.5 border-b border-[#1E45FB]/15 last:border-b-0">
                  <ProductThumb src={x.image ?? p.image} alt={x.name} />
                  <VariantTag name={x.name} />
                  <span className="font-mono text-[12.5px] text-[#555555] break-all">{x.sku}</span>
                  <span className="font-bold text-[#333333] whitespace-nowrap">{money(x.price)}</span>
                  <span className="font-bold text-[#555555] whitespace-nowrap">{x.costPrice !== undefined ? money(x.costPrice) : "غير مسجل"}</span>
                  <span className={cn('font-bold whitespace-nowrap', STOCK_TEXT_COLOR[vs])}>
                    {vs === 'out_of_stock' ? 'نفد' : x.stock}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </AccordionRow>
    </React.Fragment>
  );
};
