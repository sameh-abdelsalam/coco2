import { cn } from 'cn';
import { Chips, Field } from '@/components/common/form';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import { formatMoney } from '@/lib/money';
import { MONEY_STATUSES, type MoneyStatus } from '@/lib/returns-store';
import type { ReturnWizard } from './use-return-wizard';

/** Who owes whom, as one sentence. */
export const balanceText = (balance: number) =>
  balance > 0 ? `مستحق للعميل: ${formatMoney(Math.abs(balance))}` : balance < 0 ? `مستحق على العميل: ${formatMoney(Math.abs(balance))}` : 'لا توجد مبالغ بين المتجر والعميل';

export const balanceCls = (balance: number) =>
  cn('rounded-container p-3 text-center text-sm font-bold', balance > 0 ? 'bg-amber-50 text-amber-800' : balance < 0 ? 'bg-rose-50 text-rose-700' : 'bg-[#F1F4F7] text-[#526174]');

/** Step 4: shipping cost, the customer's share, money already paid, and the resulting balance. */
export function WizardMoneyStep({ w }: { w: ReturnWizard }) {
  const s = w.suggestion;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Field label="تكلفة الشحن على المتجر" hint={s.methodName ? `من أسعار ${s.methodName}.` : 'لا توجد طريقة شحن افتراضية بأسعار.'}>
          <MoneyInput value={w.shippingCost} onChange={w.setShippingCost} label="تكلفة الشحن" placeholder={String(s.cost)} />
        </Field>
        <Field label="يدفعها العميل من الشحن" hint="حسب سياسة طريقة الشحن. خطأ المتجر مجاني للعميل." error={w.errors.share}>
          <MoneyInput value={w.customerShare} onChange={w.setCustomerShare} label="ما يدفعه العميل من الشحن" placeholder={String(s.customerShare)} />
        </Field>
        <Field label={w.type === 'exchange' ? 'مستحق للعميل من فرق السعر' : 'دفعه العميل في القطع الراجعة'} hint={w.type === 'exchange' ? 'يُحسب من فرق سعر البديل.' : 'محسوب من فلوس الطلب، ويُرد للعميل.'}>
          <MoneyInput value={w.paidByCustomer} onChange={w.setPaidByCustomer} label="ما دفعه العميل في القطع" placeholder={String(w.effPaid)} />
        </Field>
      </div>
      {w.type === 'refusal' && w.effPaid > 0 && (
        <Chips
          label={`دفع العميل ${formatMoney(w.effPaid)} مقدمًا. ماذا تفعل بهذا المبلغ؟`}
          options={[
            { id: 'deduct', label: 'خصم الشحن ورد الباقي' },
            { id: 'keep', label: 'الاحتفاظ بالمبلغ كله' },
            { id: 'refund_all', label: 'رده كاملًا' },
          ]}
          value={w.depositChoice}
          onChange={(v) => {
            w.setCustomerShare(undefined);
            w.setDepositChoice(v as typeof w.depositChoice);
          }}
        />
      )}
      {w.type === 'return' && (
        <Chips
          label="خصم شحن الرجوع من المبلغ المردود؟"
          options={[
            { id: 'yes', label: 'نعم، يُخصم' },
            { id: 'no', label: 'لا، يُرد المبلغ كاملًا' },
          ]}
          value={w.deductShipping ? 'yes' : 'no'}
          onChange={(v) => {
            w.setCustomerShare(undefined);
            w.setDeductShipping(v === 'yes');
          }}
        />
      )}
      {w.type === 'exchange' && !w.existing ? (
        <div className={balanceCls(w.exchangeDue > 0 ? -1 : w.balance)}>
          {w.difference > 0 && <span className="block">البديل أغلى بـ {formatMoney(w.difference)}</span>}
          {w.difference < 0 && <span className="block">البديل أرخص بـ {formatMoney(-w.difference)}</span>}
          {w.exchangeDue > 0 ? `يحصّل المندوب من العميل ${formatMoney(w.exchangeDue)} مع طلب الاستبدال` : w.balance > 0 ? `مستحق للعميل: ${formatMoney(w.balance)}` :'لا يدفع العميل شيئًا مع طلب الاستبدال'}
        </div>
      ) : (
        <div className={balanceCls(w.balance)}>{balanceText(w.balance)}</div>
      )}
      {w.type !== 'exchange' && <Chips label="حالة الفلوس" options={MONEY_STATUSES} value={w.effMoneyStatus} onChange={(v) => w.setMoneyStatus(v as MoneyStatus)} />}
    </div>
  );
}
