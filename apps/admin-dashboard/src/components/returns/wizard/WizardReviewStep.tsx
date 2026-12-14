import { Pencil } from 'lucide-react';
import { Chips } from '@/components/common/form';
import { VariantTag } from '@/components/data-table/variant-tag';
import { formatMoney } from '@/lib/money';
import { CONDITION_LABELS, MONEY_STATUSES, SHIPPING_PAYERS, isDamaged, RETURN_STATUSES, RETURN_TYPES, type ReturnStatus } from '@/lib/returns-store';
import { OrderSummary } from './WizardOrderStep';
import { ExchangeBalance, balanceCls, balanceText } from './WizardMoneyStep';
import type { ReturnWizard } from './use-return-wizard';
import { refundChannels } from '@/lib/order-flow/payment-options';

/** A review block with a button that jumps back to the step that sets it. */
function Block({ title, onEdit, children }: { title: string; onEdit: () => void; children: React.ReactNode }) {
  return (
    <div className="rounded-container border border-[var(--c-line)] p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[var(--c-text-2)]">{title}</span>
        <button type="button" onClick={onEdit} className="motion-micro inline-flex items-center gap-1 text-[11px] font-bold text-[var(--c-brand)] cursor-pointer">
          <Pencil className="w-3 h-3" />
          تعديل
        </button>
      </div>
      {children}
    </div>
  );
}

/** Step 5: everything at a glance, the goods status, then save. */
export function WizardReviewStep({ w }: { w: ReturnWizard }) {
  const jump = (id: string) => w.goTo(w.steps.findIndex((s) => s.id === id));
  const typeLabel = RETURN_TYPES.find((t) => t.id === w.type)?.label ?? 'حالة غير معروفة';
  return (
    <div className="space-y-3 text-xs">
      <OrderSummary w={w} />
      <Block title="ماذا حدث" onEdit={() => jump('type')}>
        <p className="font-bold text-[var(--c-text)]">
          {typeLabel}
          {w.type !== 'refusal' && <span className="text-[var(--c-text-2)] font-normal"> - المسؤولية على {w.faultBy === 'store' ? 'المتجر' : 'العميل'}</span>}
        </p>
        {w.reason.trim() && <p className="text-[var(--c-text-2)]">{w.reason.trim()}</p>}
      </Block>
      <Block title={`القطع (${formatMoney(w.chosenValue)})`} onEdit={() => jump('items')}>
        {w.chosen.map((l, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 border-b border-[var(--c-brand)]/15 last:border-b-0 pb-1.5 last:pb-0">
            <span className="font-bold text-[var(--c-text)]">
              {l.quantity} × {l.name}
            </span>
            {l.variant && <VariantTag name={l.variant} />}
            <span className={isDamaged(l.condition) ? 'text-rose-600 font-bold' : 'text-[var(--c-brand)] font-bold'}>{CONDITION_LABELS[l.condition]}</span>
            {w.type === 'exchange' && !w.existing && (
              <span className="text-[var(--c-text-2)]">
                يُرسل بدلًا منها: {l.newName} {l.newVariant} ({formatMoney(l.newPrice)})
              </span>
            )}
          </div>
        ))}
      </Block>
      <Block title="الشحن والمبالغ" onEdit={() => jump('money')}>
        <p className="text-[var(--c-text-2)]">
          تكلفة الشحن {formatMoney(w.effShipping)} على {SHIPPING_PAYERS.find((p) => p.id === w.effPayer)?.label ?? 'غير معروف'}، يدفع العميل منها {formatMoney(w.effShare)}، ودفع في
          القطع {formatMoney(w.effPaid)}.{w.effSurcharge > 0 && <> ومبلغ إضافي على العميل بسبب التلف {formatMoney(w.effSurcharge)}.</>}
        </p>
        {w.type === 'exchange' && !w.existing ? <ExchangeBalance w={w} /> : <div className={balanceCls(w.balance)}>{balanceText(w.balance)}</div>}
        <p className="text-[var(--c-text-2)]">
          {w.refundChosen
            ? `يُرد المبلغ الآن عبر ${w.refund.channel || refundChannels()[0]}`
            : `حالة المبالغ: ${MONEY_STATUSES.find((m) => m.id === w.effMoneyStatus)?.label ?? 'حالة غير معروفة'}`}
        </p>
      </Block>
      <Chips label="أين القطع الآن؟" options={RETURN_STATUSES} value={w.status} onChange={(v) => w.setStatus(v as ReturnStatus)} />
      {w.type === 'exchange' && !w.existing && (
        <p className="rounded-container bg-[var(--c-brand-soft)] text-[var(--c-brand)] p-3 font-bold">
          عند الحفظ سيُنشأ طلب جديد بالقطع البديلة، مرتبط بالطلب {w.order?.orderNumber}.
        </p>
      )}
    </div>
  );
}
