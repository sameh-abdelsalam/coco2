import { useState } from 'react';
import { cn } from 'cn';
import { availableActions, type ActionRule, type OrderActionId } from '@/lib/order-flow/rules';
import { ReturnWizardModal, type ReturnWizardRequest } from '@/components/returns/wizard/ReturnWizardModal';
import type { FullOrder } from '@/types';
import { OrderActionDialog, type ActionRequest } from './OrderActionDialog';

/** Actions that open the refusal / return / exchange window, with the case type to start from. */
const CASE_ACTIONS: Partial<Record<OrderActionId, 'refusal' | 'return' | 'exchange'>> = { refuse: 'refusal', return: 'return', exchange: 'exchange' };

const btnCls = (tone: ActionRule['tone'], blocked: boolean) =>
  cn(
    'motion-micro motion-press px-3 py-2 rounded-control text-xs font-bold border cursor-pointer disabled:cursor-not-allowed disabled:opacity-60',
    tone === 'primary' && !blocked && 'bg-[var(--c-brand)] text-[var(--c-on-brand)] border-transparent hover:bg-[var(--c-brand-hover)]',
    tone === 'danger' && !blocked && 'bg-[var(--c-surface)] text-rose-600 border-rose-200',
    (tone === 'normal' || blocked) && 'bg-[var(--c-surface)] text-[var(--c-text)] border-[var(--c-line)] hover:bg-[var(--c-brand-soft)]',
  );

/**
 * The next steps allowed for an order, as buttons. Only what the rules allow is shown; a step
 * that is blocked (for example preparing before the transfer arrived) shows why. Each button
 * opens its floating window. `inline` (table accordions) puts the title on the right and the
 * buttons beside it.
 */
export function OrderActionsBar({ order, group, title, inline }: { order: FullOrder; group: ActionRule['group']; title?: string; inline?: boolean }) {
  const [request, setRequest] = useState<ActionRequest | null>(null);
  const [caseRequest, setCaseRequest] = useState<ReturnWizardRequest | null>(null);
  const actions = availableActions(order, group);
  const blockedReasons = [...new Set(actions.map((a) => a.blocked).filter(Boolean))];

  const open = (id: OrderActionId) => {
    const type = CASE_ACTIONS[id];
    if (type) setCaseRequest({ orderId: order.id, type });
    else setRequest({ orderId: order.id, action: id });
  };

  return (
    <div className={cn('space-y-2', inline && 'text-right')}>
      <div className={cn(inline ? 'flex flex-wrap items-center gap-x-3 gap-y-2' : 'space-y-2')}>
        {title && <span className={cn('block text-xs font-bold text-[var(--c-text-2)]', inline && 'shrink-0')}>{title}</span>}
        {actions.length === 0 ? (
          <p className="text-xs text-[var(--c-muted)]">
            {order.actions?.some((a) => a.group === group)
              ? 'الخطوة التالية تحتاج صلاحية من مالك المتجر.'
              : group === 'money'
                ? 'لا يوجد إجراء على المبالغ الآن.'
                : 'لا توجد خطوة تالية لهذا الطلب.'}
          </p>
        ) : (
          <div className={cn('flex flex-wrap gap-1.5', !inline && 'justify-center')}>
            {actions.map(({ rule, blocked }) => (
              <button key={rule.id} type="button" disabled={!!blocked} title={blocked} onClick={() => open(rule.id)} className={btnCls(rule.tone, !!blocked)}>
                {rule.label}
              </button>
            ))}
          </div>
        )}
      </div>
      {blockedReasons.map((r) => (
        <p key={r} className={cn('text-[11px] text-amber-700', inline ? 'text-right' : 'text-center')}>
          {r}
        </p>
      ))}
      <OrderActionDialog request={request} onClose={() => setRequest(null)} />
      <ReturnWizardModal request={caseRequest} onClose={() => setCaseRequest(null)} />
    </div>
  );
}
