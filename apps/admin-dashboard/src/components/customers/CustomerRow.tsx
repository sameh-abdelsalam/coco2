import React from 'react';
import { ChevronDown, Eye, Pencil, Phone, PhoneForwarded, Trash2 } from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';
import { cn } from 'cn';
import { AccordionFields, SelectionCheckbox, selectedRowClass } from '@/components/data-table';
import { RecordNo } from '@/components/data-table/record-no';
import { renderRateCircle, getDeliveryAdvice } from '@/components/common/delivery-rate';
import { deliveryRateOf, type Customer } from '@/lib/customers-store';
import { formatMoney as money } from '@/lib/money';
import { telLink, whatsappLink } from '@/lib/phone';
import type { FullOrder } from '@/types';
import type { CustomerPanel } from './customers-list-config';

const chevron = (open: boolean) => (
  <ChevronDown className={cn('w-3.5 h-3.5 text-[#64748B] shrink-0 transition-transform duration-200', open && 'rotate-180 text-[#E60000]')} />
);

type Props = {
  c: Customer;
  orders: FullOrder[];
  totalSpent: number;
  selected: boolean;
  onSelect: () => void;
  isOpen: (panel?: CustomerPanel) => boolean;
  openPanel: CustomerPanel | undefined;
  onToggle: (panel: CustomerPanel) => void;
  onEdit: () => void;
  onView: () => void;
  onDelete: () => void;
};

/** One customer row and, when a panel is open, its details row. */
export const CustomerRow: React.FC<Props> = ({ c, orders, totalSpent, selected, onSelect, isOpen, openPanel, onToggle, onEdit, onView, onDelete }) => {
  const rate = deliveryRateOf(c);
  const open = isOpen();
  return (
    <>
      <tr
        aria-selected={selected}
        className={cn(
          'transition-colors group cursor-default',
          selected ? selectedRowClass : open ? 'bg-[#F1F5F9] [&>td:first-child]:shadow-[inset_-3px_0_0_#E60000]' : '',
        )}
      >
        <td className="py-3 px-1 text-center align-middle">
          <SelectionCheckbox state={selected} onChange={onSelect} label={`تحديد ${c.name}`} />
        </td>
        <td className="py-3 px-1.5 align-middle font-bold text-[#1E2022]">{c.name}<RecordNo number={c.number} /></td>

        {/* Contact: call and WhatsApp icons, details in the accordion */}
        <td className="py-3 px-1 align-middle whitespace-nowrap">
          <div className="inline-flex items-center gap-1">
            <a
              href={telLink(c.phone)}
              title={`اتصال: ${c.phone}`}
              aria-label={`اتصال بالعميل ${c.name}`}
              className="motion-micro w-7 h-7 rounded-icon border border-[#E2E5EB] bg-white text-[#1E2022] flex items-center justify-center"
            >
              <Phone className="w-3.5 h-3.5" />
            </a>
            {c.hasWhatsApp && (
              <a
                href={whatsappLink(c.phone)}
                target="_blank"
                rel="noreferrer"
                title="مراسلة عبر واتساب"
                aria-label={`مراسلة ${c.name} عبر واتساب`}
                className="motion-micro w-7 h-7 rounded-icon border border-[#E60000]/30 bg-[#F1F5F9] text-[#BD0000] flex items-center justify-center"
              >
                <SiWhatsapp className="w-3.5 h-3.5 text-[#25D366]" />
              </a>
            )}
            <button
              type="button"
              onClick={() => onToggle('contact')}
              aria-expanded={isOpen('contact')}
              aria-label="عرض بيانات التواصل"
              className="motion-micro w-6 h-7 rounded-icon flex items-center justify-center cursor-pointer"
            >
              {chevron(isOpen('contact'))}
            </button>
          </div>
        </td>

        {/* Address: governorate only, details in the accordion */}
        <td className="py-3 px-1 align-middle whitespace-nowrap">
          <button
            type="button"
            onClick={() => onToggle('address')}
            aria-expanded={isOpen('address')}
            title="عرض العنوان بالتفصيل"
            className="motion-micro inline-flex items-center gap-1 px-1.5 py-0.5 rounded-control cursor-pointer"
          >
            <span className="font-bold text-[#1E2022]">{c.governorate || 'غير محدد'}</span>
            {chevron(isOpen('address'))}
          </button>
        </td>

        {/* Delivery rate */}
        <td className="py-3 px-0.5 align-middle whitespace-nowrap">
          <button
            type="button"
            onClick={() => onToggle('delivery')}
            aria-expanded={isOpen('delivery')}
            title="عرض تفاصيل نسبة الاستلام"
            className="motion-micro inline-flex items-center gap-0.5 px-1 py-0.5 rounded-control cursor-pointer"
          >
            {renderRateCircle(rate)}
            {chevron(isOpen('delivery'))}
          </button>
        </td>

        <td className="py-3 px-1.5 align-middle font-bold text-[#1E2022] whitespace-nowrap">{orders.length}</td>
        <td className="py-3 px-1.5 align-middle font-bold text-[#1E2022] whitespace-nowrap">{money(totalSpent)}</td>
        <td className="py-3 px-1.5 align-middle text-[#64748B] whitespace-nowrap">{orders[0]?.date ?? 'لا يوجد'}</td>
        <td className="py-3 px-2 text-center align-middle whitespace-nowrap">
          <div className="inline-flex items-center justify-center gap-1">
            <button
              type="button"
              onClick={onEdit}
              title="تعديل العميل"
              aria-label={`تعديل ${c.name}`}
              className="motion-micro p-1.5 rounded-icon bg-white text-[#1E2022] border border-[#E2E5EB] cursor-pointer shrink-0"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onView}
              title="معاينة العميل"
              aria-label={`معاينة ${c.name}`}
              className="motion-micro p-1.5 rounded-icon bg-white text-[#1E2022] border border-[#E2E5EB] cursor-pointer shrink-0"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onDelete}
              title="حذف العميل"
              aria-label={`حذف ${c.name}`}
              className="motion-micro p-1.5 rounded-icon bg-white text-rose-600 border border-rose-200 cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </td>
      </tr>

      {open && (
        <tr className="bg-[#F8FAFC] [&>td]:shadow-[inset_-3px_0_0_#E60000]">
          <td colSpan={9} className="px-3 py-2.5">
            {/* w-0 + min-w-full: the details never widen the table columns */}
            <div className="w-0 min-w-full">
              {openPanel === 'contact' && (
                <AccordionFields
                  fields={[
                    { label: 'الموبايل', value: c.phone, ltr: true },
                    { label: 'موبايل إضافي', value: c.altPhone, ltr: true },
                    { label: 'واتساب', value: c.hasWhatsApp ? 'متاح على الرقم الأساسي' : 'غير متاح' },
                    {
                      label: 'تواصل سريع',
                      value: (
                        <span className="inline-flex gap-1.5 justify-center">
                          <a
                            href={telLink(c.phone)}
                            title="اتصال"
                            aria-label={`اتصال بالعميل ${c.name}`}
                            className="motion-micro w-8 h-8 rounded-icon border border-[#E2E5EB] bg-white text-[#1E2022] flex items-center justify-center"
                          >
                            <Phone className="w-4 h-4" />
                          </a>
                          {c.hasWhatsApp && (
                            <a
                              href={whatsappLink(c.phone)}
                              target="_blank"
                              rel="noreferrer"
                              title="واتساب"
                              aria-label={`مراسلة ${c.name} عبر واتساب`}
                              className="motion-micro w-8 h-8 rounded-icon border border-[#E60000]/30 bg-[#F1F5F9] text-[#BD0000] flex items-center justify-center"
                            >
                              <SiWhatsapp className="w-4 h-4 text-[#25D366]" />
                            </a>
                          )}
                          {c.altPhone && (
                            <a
                              href={telLink(c.altPhone)}
                              title="اتصال بالرقم الإضافي"
                              aria-label={`اتصال بالرقم الإضافي للعميل ${c.name}`}
                              className="motion-micro w-8 h-8 rounded-icon border border-[#E2E5EB] bg-white text-[#64748B] flex items-center justify-center"
                            >
                              <PhoneForwarded className="w-4 h-4" />
                            </a>
                          )}
                        </span>
                      ),
                    },
                    { label: 'ملاحظات', value: c.notes },
                  ]}
                />
              )}
              {openPanel === 'address' && (
                <AccordionFields
                  fields={[
                    { label: 'المحافظة', value: c.governorate },
                    { label: 'العنوان بالتفصيل', value: c.address },
                  ]}
                />
              )}
              {openPanel === 'delivery' && (
                <AccordionFields
                  fields={[
                    { label: 'نسبة الاستلام', value: `${rate}%` },
                    { label: 'استلم', value: String(c.deliveredOrders) },
                    { label: 'رفض', value: String(c.refusedOrders) },
                    { label: 'أرجع بعد الاستلام', value: String(c.returnedOrders ?? 0) },
                    { label: 'ملغي أو قيد التنفيذ', value: String(c.openOrders) },
                    { label: 'نصيحة', value: getDeliveryAdvice(rate) },
                  ]}
                />
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
};
