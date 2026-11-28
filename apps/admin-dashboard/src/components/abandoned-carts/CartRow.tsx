import React from 'react';
import { ChevronDown, Trash2 } from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';
import { cn } from 'cn';
import { SelectionCheckbox, selectedRowClass, AccordionRow } from '@/components/data-table';
import { RecordNo } from '@/components/data-table/record-no';
import { CART_STEPS, cartValue, type AbandonedCart } from '@/lib/abandoned-carts-store';
import { formatMoney as money } from '@/lib/money';
import { whatsappLink } from '@/lib/phone';
import { activityLabel, scoreColor, sourceLabel, statusOf } from './carts-config';

type Props = {
  c: AbandonedCart;
  selected: boolean;
  onSelect: () => void;
  expanded: boolean;
  onToggle: () => void;
  onDelete: () => void;
};

/** One cart row and, when open, the cart items under it. */
export const CartRow: React.FC<Props> = ({ c, selected, onSelect, expanded, onToggle, onDelete }) => {
  const st = statusOf(c.status);
  return (
    <>
      <tr
        aria-selected={selected}
        className={cn(
          'transition-colors cursor-default',
          selected ? selectedRowClass : expanded ? 'bg-[#EAF7F0] [&>td:first-child]:shadow-[inset_-3px_0_0_#0F9D58]' : '',
        )}
      >
        <td className="py-3 px-1 align-middle">
          <SelectionCheckbox state={selected} onChange={onSelect} label={`تحديد سلة ${c.customerName}`} />
        </td>
        <td className="py-3 px-1.5 align-middle font-bold text-[#333333]">{c.customerName}<RecordNo number={c.number} /></td>
        <td className="py-3 px-1.5 align-middle font-mono text-[#555555] whitespace-nowrap" dir="ltr">
          {c.phone}
        </td>
        <td className="py-3 px-1 align-middle whitespace-nowrap">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={expanded}
            title="عرض محتوى السلة"
            className="motion-micro inline-flex items-center gap-1 px-1.5 py-0.5 rounded-control cursor-pointer"
          >
            <span className="font-bold text-[#333333]">{money(cartValue(c))}</span>
            <ChevronDown className={cn('w-3.5 h-3.5 text-[#555555] transition-transform duration-200', expanded && 'rotate-180 text-[#0F9D58]')} />
          </button>
        </td>
        <td className="py-3 px-1.5 align-middle text-[#555555]">{c.step ? CART_STEPS[c.step] : '-'}</td>
        <td className="py-3 px-1.5 align-middle text-[#555555]" title={c.attribution?.campaign ? `الحملة: ${c.attribution.campaign}` : undefined}>
          {sourceLabel(c)}
          {c.attribution?.campaign && <span className="block text-[10px] text-[#737373]">{c.attribution.campaign}</span>}
        </td>
        <td className={cn('py-3 px-1.5 align-middle font-bold', scoreColor(c.score ?? 0))} title="الأولوية من 100: نسبة استلام العميل وقيمة السلة ومرحلة توقفه">
          {c.score ?? '-'}
        </td>
        <td className="py-3 px-1.5 align-middle text-[#555555] whitespace-nowrap">{activityLabel(c.lastActivity)}</td>
        <td className="py-3 px-1.5 align-middle text-[#555555]">{c.messagesSent ?? 0}</td>
        <td className={cn('py-3 px-1.5 align-middle font-bold leading-tight', st.color)}>{st.label}</td>
        <td className="py-3 px-2 align-middle whitespace-nowrap">
          <div className="inline-flex items-center gap-1">
            <a
              href={whatsappLink(c.phone)}
              target="_blank"
              rel="noreferrer"
              title="مراسلة العميل عبر واتساب"
              aria-label={`مراسلة ${c.customerName} عبر واتساب`}
              className="motion-micro p-1.5 rounded-icon bg-[#EAF7F0] text-[#25D366] border border-[#0F9D58]/30"
            >
              <SiWhatsapp className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={onDelete}
              title="حذف السلة"
              aria-label={`حذف سلة ${c.customerName}`}
              className="motion-micro p-1.5 rounded-icon bg-white text-rose-700 border border-rose-300 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </td>
      </tr>
      <AccordionRow open={expanded} colSpan={11} className="bg-[#F4FBF7] [&>td]:shadow-[inset_-3px_0_0_#0F9D58]">
        <div className="w-0 min-w-full">
          <div className="motion-enter w-full text-xs text-center">
            <div className="grid grid-cols-[2fr_1.5fr_1fr_1fr_1fr] gap-x-4 text-[11px] text-[#555555] pb-2 mb-1 border-b border-[#0F9D58]/30">
              {['المنتج', 'المتغير', 'الكمية', 'سعر القطعة', 'الإجمالي'].map((h) => (
                <span key={h}>{h}</span>
              ))}
            </div>
            {c.items.map((it, i) => (
              <div key={i} className="grid grid-cols-[2fr_1.5fr_1fr_1fr_1fr] gap-x-4 items-center py-1.5 border-b border-[#0F9D58]/15 last:border-b-0">
                <span className="font-bold text-[#333333]">{it.name}</span>
                <span className="text-[#555555]">{it.variant || '-'}</span>
                <span className="font-bold">{it.quantity}</span>
                <span>{money(it.unitPrice)}</span>
                <span className="font-bold text-[#0B5E3B]">{money(it.unitPrice * it.quantity)}</span>
              </div>
            ))}
            {c.orderNumber && (
              <p className="mt-2 text-[#555555]">
                تحوّلت إلى الطلب <span className="font-bold font-mono text-[#333333]">{c.orderNumber}</span>
                {!!c.recoveredTotal && <> بقيمة <span className="font-bold text-[#0B5E3B]">{money(c.recoveredTotal / 100)}</span></>}
                {c.couponCode && <> باستخدام كود الخصم <span className="font-mono" dir="ltr">{c.couponCode}</span></>}
              </p>
            )}
          </div>
        </div>
      </AccordionRow>
    </>
  );
};
