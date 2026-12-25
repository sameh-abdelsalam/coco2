import { canEdit } from '@/lib/permissions';
import React from 'react';
import { ChevronDown, Eye, Pencil, Phone, PhoneForwarded, Trash2 } from 'lucide-react';
import { WhatsAppIcon } from '@/components/common/BrandIcons';
import { cn } from 'cn';
import { AccordionFields, SelectionCheckbox, selectedRowClass, AccordionRow } from '@/components/data-table';
import { RecordNo } from '@/components/data-table/record-no';
import { PlatformBadge, RecommendationBadge, TierBadge } from '@/components/common/tier-badge';
import { useTierTexts } from '@/lib/customer-tier';
import { blockedText, isCustomerBlocked, type Customer } from '@/lib/customers-store';
import { formatMoney as money } from '@/lib/money';
import { telLink, whatsappLink } from '@/lib/phone';
import type { CustomerPanel } from './customers-list-config';
import { leavingProps } from '@/lib/collection';
import { DateLines } from '@/components/common/DateLines';

const chevron = (open: boolean) => <ChevronDown className={cn('w-3.5 h-3.5 text-[var(--c-text-2)] shrink-0 motion-micro', open && 'rotate-180 text-[var(--c-brand)]')} />;

type Props = {
  c: Customer;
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
export const CustomerRow: React.FC<Props> = ({ c, selected, onSelect, isOpen, openPanel, onToggle, onEdit, onView, onDelete }) => {
  const tierTexts = useTierTexts();
  const r = c.rating;
  const open = isOpen();
  return (
    <>
      <tr
        {...leavingProps(c.id)}
        aria-selected={selected}
        className={cn(
          'motion-micro group cursor-default',
          selected ? selectedRowClass : open ? 'bg-[var(--c-brand-soft)] [&>td:first-child]:shadow-[inset_-3px_0_0_var(--c-brand)]' : '',
        )}
      >
        <td className="py-3 px-1 text-center align-middle">
          <SelectionCheckbox state={selected} onChange={onSelect} label={`تحديد ${c.name}`} />
        </td>
        <td className="py-3 px-1.5 align-middle font-bold text-[var(--c-text)]">
          {c.name}
          <RecordNo number={c.number} />
          {isCustomerBlocked(c) && (
            <span className="block text-[10px] text-rose-700" title={blockedText(c)}>
              عميل محظور
            </span>
          )}
        </td>

        {/* Contact: call and WhatsApp icons, details in the accordion */}
        <td className="py-3 px-1 align-middle whitespace-nowrap">
          <div className="inline-flex items-center gap-1">
            <a
              href={telLink(c.phone)}
              title={`اتصال: ${c.phone}`}
              aria-label={`اتصال بالعميل ${c.name}`}
              className="motion-micro w-7 h-7 rounded-icon border border-[var(--c-line)] bg-[var(--c-surface)] text-[var(--c-text)] flex items-center justify-center"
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
                className="motion-micro w-7 h-7 rounded-icon border border-[var(--c-brand)]/30 bg-[var(--c-brand-soft)] text-[var(--c-brand)] flex items-center justify-center"
              >
                <WhatsAppIcon className="w-3.5 h-3.5 text-[#25D366]" />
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
            <span className="font-bold text-[var(--c-text)]">{c.governorate || 'غير محدد'}</span>
            {chevron(isOpen('address'))}
          </button>
        </td>

        {/* Delivery rate */}
        <td className="py-3 px-0.5 align-middle whitespace-nowrap">
          <button
            type="button"
            onClick={() => onToggle('delivery')}
            aria-expanded={isOpen('delivery')}
            title="عرض تفاصيل تقييم العميل"
            className="motion-micro inline-flex items-center gap-0.5 px-1 py-0.5 rounded-control cursor-pointer"
          >
            <span className="inline-flex flex-col items-center gap-1">
              <TierBadge rating={r} compact />
            </span>
            {chevron(isOpen('delivery'))}
          </button>
        </td>

        <td className="py-3 px-1.5 align-middle font-bold text-[var(--c-text)] whitespace-nowrap">{c.ordersCount ?? 0}</td>
        <td className="py-3 px-1.5 align-middle font-bold text-[var(--c-text)] whitespace-nowrap">{money(c.totalSpent ?? 0)}</td>
        <td className="py-3 px-1.5 align-middle text-[var(--c-text-2)] whitespace-nowrap">{c.lastOrderDate ? <DateLines text={c.lastOrderDate} /> : 'لا يوجد'}</td>
        <td className="py-3 px-2 text-center align-middle whitespace-nowrap">
          <div className="inline-flex items-center justify-center gap-1">
            {canEdit('customers') && (
              <button
                type="button"
                onClick={onEdit}
                title="تعديل العميل"
                aria-label={`تعديل ${c.name}`}
                className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] text-[var(--c-text)] border border-[var(--c-line-strong)] cursor-pointer shrink-0"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onView}
              title="معاينة العميل"
              aria-label={`معاينة ${c.name}`}
              className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] text-[var(--c-text)] border border-[var(--c-line-strong)] cursor-pointer shrink-0"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
            {canEdit('customers') && (
              <button
                type="button"
                onClick={onDelete}
                title="حذف العميل"
                aria-label={`حذف ${c.name}`}
                className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] text-rose-700 border border-rose-300 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </td>
      </tr>

      <AccordionRow open={open} colSpan={9} className="bg-[var(--c-surface-2)] [&>td]:shadow-[inset_-3px_0_0_var(--c-brand)]">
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
                        className="motion-micro w-8 h-8 rounded-icon border border-[var(--c-line)] bg-[var(--c-surface)] text-[var(--c-text)] flex items-center justify-center"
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
                          className="motion-micro w-8 h-8 rounded-icon border border-[var(--c-brand)]/30 bg-[var(--c-brand-soft)] text-[var(--c-brand)] flex items-center justify-center"
                        >
                          <WhatsAppIcon className="w-4 h-4 text-[#25D366]" />
                        </a>
                      )}
                      {c.altPhone && (
                        <a
                          href={telLink(c.altPhone)}
                          title="اتصال بالرقم الإضافي"
                          aria-label={`اتصال بالرقم الإضافي للعميل ${c.name}`}
                          className="motion-micro w-8 h-8 rounded-icon border border-[var(--c-line)] bg-[var(--c-surface)] text-[var(--c-text-2)] flex items-center justify-center"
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
            // Same fields, order and advice as the order's rating panel (owner, 2026-12-13).
            <div className="space-y-2">
              <AccordionFields
                fields={[
                  { label: 'التقييم', value: <TierBadge rating={r} compact /> },
                  { label: 'على المنصة', value: <PlatformBadge rating={c.platform} compact /> },
                  { label: 'نسبة الاستلام', value: r?.rate == null ? 'عميل جديد' : `${r.rate}%` },
                  { label: 'المطلوب قبل الشحن', value: tierTexts.action(r?.tier) },
                  { label: 'استلم', value: String(r?.delivered ?? 0) },
                  { label: 'رفض', value: String(r?.refused ?? 0) },
                  { label: 'أرجع بعد الاستلام', value: `${r?.returned ?? 0}${r && r.delivered ? ` (${r.returnRate}%)` : ''}` },
                  { label: 'ملغي أو قيد التنفيذ', value: String(c.openOrders ?? 0) },
                ]}
              />
              <RecommendationBadge tier={r?.tier ?? 'new'} />
            </div>
          )}
        </div>
      </AccordionRow>
    </>
  );
};
