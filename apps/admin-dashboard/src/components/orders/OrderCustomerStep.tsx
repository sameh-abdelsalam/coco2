import React from 'react';
import { UserCheck } from 'lucide-react';
import { cn } from 'cn';
import { GovernorateSelect } from '@/components/common/GovernorateSelect';
import { Chips, Field, Step, inputCls, type FieldErrors } from '@/components/common/form';
import type { FullOrder } from '@/types';
import type { ReturnCase } from '@/lib/returns-store';
import { formatMoney } from '@/lib/money';
import { AD_SOURCES, type AdSourceId } from '@/lib/order-sources';
import type { OrderCustomer } from './use-order-customer';
import { PhoneWarnings } from './PhoneWarnings';

type Props = {
  c: OrderCustomer;
  existing: FullOrder | undefined;
  /** Areas the chosen shipping method prices separately in this governorate. */
  areas: string[];
  /** Amount the customer owes from earlier returns, and those cases. */
  owed: number;
  owedCases: ReturnCase[];
  addOwed: boolean;
  setAddOwed: (v: boolean) => void;
  errors: FieldErrors;
};

/** Step 1: the customer's mobile (a known one fills the rest), name, WhatsApp, address, area, an amount owed from a return, and the source. */
export const OrderCustomerStep: React.FC<Props> = ({ c, existing, areas, owed, owedCases, addOwed, setAddOwed, errors }) => (
    <Step n={1} className="z-30" title="بيانات العميل" hint="إذا كان الرقم لعميل سابق، تظهر بياناته تلقائيًا.">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="رقم الموبايل" error={errors.phone}>
          <input
            value={c.phone}
            onChange={(e) => c.changePhone(e.target.value)}
            inputMode="tel"
            dir="ltr"
            placeholder="مثال: 01012345678"
            className={cn(inputCls, 'text-right')}
          />
        </Field>
        <Field label="اسم العميل" error={errors.name}>
          <input value={c.name} onChange={(e) => c.setName(e.target.value)} placeholder="مثال: محمد أحمد" className={inputCls} />
        </Field>
      </div>

      <PhoneWarnings phone={c.phone} excludeId={existing?.id} />

      {c.knownCustomer && (
        <p className="motion-enter flex items-center gap-1.5 text-xs font-bold text-[#0B5E3B]">
          <UserCheck className="w-4 h-4" />
          عميل سابق، تمت تعبئة بياناته تلقائيًا ويمكنك تعديلها.
        </p>
      )}

      <label className="inline-flex items-center gap-2 text-xs font-bold text-[#333333] cursor-pointer select-none">
        <input
          type="checkbox"
          checked={c.hasWhatsApp}
          onChange={(e) => c.setHasWhatsApp(e.target.checked)}
          className="w-4 h-4 accent-[#0F9D58] cursor-pointer"
        />
        هذا الرقم عليه واتساب
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Field label="المحافظة" error={errors.governorate}>
          <GovernorateSelect value={c.governorate} onChange={c.changeGovernorate} />
        </Field>
        <Field label="العنوان بالتفصيل" error={errors.address} className="sm:col-span-2">
          <input
            value={c.address}
            onChange={(e) => c.setAddress(e.target.value)}
            placeholder="المنطقة، الشارع، رقم العمارة، الدور، الشقة"
            className={inputCls}
          />
        </Field>
      </div>
      {areas.length > 0 && (
        <Chips
          label="المنطقة (لشركة الشحن أسعار خاصة بها)"
          options={[{ id: '', label: 'منطقة أخرى' }, ...areas.map((a) => ({ id: a, label: a }))]}
          value={areas.includes(c.area) ? c.area : ''}
          onChange={c.setArea}
        />
      )}
      {owed > 0 && (
        <label className="flex items-start gap-2 rounded-container bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 cursor-pointer">
          <input type="checkbox" checked={addOwed} onChange={(e) => setAddOwed(e.target.checked)} className="mt-0.5 w-4 h-4 accent-[#0F9D58] cursor-pointer" />
          <span>
            على هذا العميل <b>{formatMoney(owed)}</b> من مرتجع سابق ({owedCases.map((c) => c.orderNumber).join('، ')}). أضفها على هذا الطلب ليحصّلها المندوب.
          </span>
        </label>
      )}
      {existing?.channel === 'store' ? (
        <p className="text-xs text-[#555555]">مصدر الطلب من تتبع إعلانات المتجر: {existing.sourceLabel}</p>
      ) : (
        <Chips label="من أين جاء العميل؟" options={AD_SOURCES.map((a) => ({ id: a.id, label: a.label }))} value={c.adSource} onChange={(v) => c.setAdSource(v as AdSourceId)} />
      )}
    </Step>
);
