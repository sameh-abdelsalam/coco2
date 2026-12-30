import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, X } from 'lucide-react';
import { cn } from 'cn';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { useReturnWizard, type ReturnWizard, type ReturnWizardRequest } from './use-return-wizard';
import { WizardOrderStep } from './WizardOrderStep';
import { WizardTypeStep } from './WizardTypeStep';
import { WizardItemsStep } from './WizardItemsStep';
import { WizardMoneyStep } from './WizardMoneyStep';
import { WizardReviewStep } from './WizardReviewStep';
import { usePinGate } from '@/components/common/PinGate';

export type { ReturnWizardRequest } from './use-return-wizard';

const btn =
  'motion-micro motion-press inline-flex items-center gap-1.5 px-4 py-2.5 rounded-control text-sm font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const primaryBtn = cn(btn, 'bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)]');
const secondaryBtn = cn(btn, 'bg-[var(--c-surface)] text-[var(--c-text)] border border-[var(--c-line)] hover:bg-[var(--c-brand-soft)]');

/** Numbered steps; done steps can be clicked to go back to them. */
function StepIndicator({ w }: { w: ReturnWizard }) {
  return (
    <ol className="flex items-center gap-1.5" aria-label="خطوات التسجيل">
      {w.steps.map((s, i) => {
        const done = i < w.stepIndex;
        const current = i === w.stepIndex;
        return (
          <li key={s.id} className="flex-1 min-w-0">
            <button
              type="button"
              disabled={!done}
              onClick={() => w.goTo(i)}
              aria-current={current ? 'step' : undefined}
              className="w-full flex flex-col items-center gap-1 cursor-pointer disabled:cursor-default"
            >
              <span
                className={cn(
                  'motion-micro w-7 h-7 rounded-icon flex items-center justify-center text-xs font-bold border',
                  current
                    ? 'bg-[var(--c-brand)] text-[var(--c-on-brand)] border-transparent'
                    : done
                      ? 'bg-[var(--c-brand-soft)] text-[var(--c-brand)] border-[var(--c-brand)]/40'
                      : 'bg-[var(--c-surface)] text-[var(--c-muted)] border-[var(--c-line)]',
                )}
              >
                {done ? <Check className="w-3.5 h-3.5" /> : i + 1}
              </span>
              <span className={cn('text-[10px] font-bold truncate max-w-full', current ? 'text-[var(--c-text)]' : 'text-[var(--c-muted)]')}>{s.label}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

const STEP_VIEWS = { order: WizardOrderStep, type: WizardTypeStep, items: WizardItemsStep, money: WizardMoneyStep, review: WizardReviewStep };

/** Shown after saving: what was saved and, for an exchange, a link to the new order. */
function SavedView({ w, onClose }: { w: ReturnWizard; onClose: () => void }) {
  const navigate = useNavigate();
  const newOrder = w.saved?.newOrder;
  return (
    <div className="p-6 space-y-4 text-center">
      <CheckCircle2 className="w-10 h-10 text-[var(--c-brand)] mx-auto" />
      <p className="text-sm font-bold text-[var(--c-text)]">{w.existing ? 'تم حفظ التعديلات.' : 'تم تسجيل الحالة.'}</p>
      {w.saved?.refundError && (
        <p className="rounded-container bg-amber-50 text-amber-800 p-3 text-xs">سُجّلت الحالة، لكن لم يُسجَّل رد المبلغ: {w.saved.refundError} يمكنك رده من صفحة الطلب.</p>
      )}
      {newOrder && (
        <div className="rounded-container bg-[var(--c-brand-soft)] p-3 text-xs text-[var(--c-brand)] space-y-2">
          <p className="font-bold">أُنشئ طلب الاستبدال {newOrder.orderNumber} بالقطع البديلة.</p>
          <button
            type="button"
            onClick={() => {
              onClose();
              navigate(`/orders/${newOrder.id}`);
            }}
            className={cn(primaryBtn, 'text-xs')}
          >
            فتح الطلب {newOrder.orderNumber}
          </button>
        </div>
      )}
      <button type="button" autoFocus onClick={onClose} className={secondaryBtn}>
        إغلاق
      </button>
    </div>
  );
}

function WizardBody({ request, closing, busy, onClose }: { request: ReturnWizardRequest; closing: boolean; busy: { current: boolean }; onClose: () => void }) {
  const w = useReturnWizard(request);
  useEffect(() => {
    busy.current = w.saving;
  }, [busy, w.saving]);
  const View = STEP_VIEWS[w.step.id];
  // Paying a refund needs the owner's PIN when an employee uses the dashboard.
  const pin = usePinGate();
  const save = () => pin.guard(w.refundChosen, 'رد المبلغ للعميل', (actor) => w.save(actor));

  const title = w.existing ? `تعديل حالة الطلب ${w.existing.orderNumber}` : 'تسجيل رفض أو مرتجع أو استبدال';

  return (
    <>
      <header className="p-4 sm:p-5 border-b border-[var(--c-line)] bg-[var(--c-brand-soft)] flex items-center justify-between gap-3">
        <h3 id="return-wizard-title" className="text-sm font-bold text-[var(--c-text)]">
          {title}
        </h3>
        <button
          type="button"
          onClick={onClose}
          disabled={closing || w.saving}
          aria-label="إغلاق"
          className="motion-micro w-8 h-8 rounded-icon bg-[var(--c-surface)] border border-[var(--c-line-strong)] flex items-center justify-center text-[var(--c-text)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </header>

      {w.notFound ? (
        <p className="p-6 text-center text-sm text-[var(--c-text-2)]">هذه الحالة غير موجودة. ربما حُذفت.</p>
      ) : w.saved ? (
        <SavedView w={w} onClose={onClose} />
      ) : (
        <>
          <div className="px-4 sm:px-5 pt-4">
            <StepIndicator w={w} />
          </div>
          <div key={w.step.id} className="motion-enter p-4 sm:p-5 space-y-4 overflow-y-auto">
            <div>
              <h4 className="text-base font-bold text-[var(--c-text)]">{w.step.question}</h4>
              <p className="text-xs text-[var(--c-text-2)] mt-0.5">{w.step.hint}</p>
            </div>
            <View w={w} />
          </div>
          <footer className="px-4 sm:px-5 py-3 border-t border-[var(--c-line)] bg-[var(--c-brand-soft)] flex items-center justify-between gap-2">
            {w.stepIndex > 0 ? (
              <button type="button" onClick={w.back} disabled={closing || w.saving} className={secondaryBtn}>
                <ArrowRight className="w-4 h-4" />
                السابق
              </button>
            ) : (
              <button type="button" onClick={onClose} disabled={closing || w.saving} className={secondaryBtn}>
                إلغاء
              </button>
            )}
            {w.isLast ? (
              <button type="button" onClick={save} disabled={closing || w.saving} className={primaryBtn}>
                <Check className="w-4 h-4" />
                {w.existing ? 'حفظ التعديلات' : 'تسجيل الحالة'}
              </button>
            ) : (
              <button type="button" onClick={w.next} disabled={closing} className={primaryBtn}>
                التالي
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
          </footer>
        </>
      )}
      {pin.dialog}
    </>
  );
}

/**
 * The only way to register or edit a refusal, return or exchange: a floating step-by-step window.
 * Pass `request` to open it (with `orderId` to start from an order, or `editId` to edit a case).
 */
export function ReturnWizardModal({ request, onClose }: { request: ReturnWizardRequest | null; onClose: () => void }) {
  const presence = usePresence(request);
  // While it saves the window stays, so a refusal is always read.
  const busy = useRef(false);
  if (!presence.mounted) return null;
  return (
    <ModalOverlay onClose={() => !busy.current && onClose()}>
      <div data-state={presence.state} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-[100] backdrop-blur-sm" role="presentation">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="return-wizard-title"
          dir="rtl"
          onClick={(e) => e.stopPropagation()}
          data-state={presence.state}
          className="motion-dialog bg-[var(--c-surface)] rounded-surface border border-[var(--c-line)] shadow-2xl max-w-2xl w-full max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden"
        >
          <WizardBody request={presence.value} closing={presence.state === 'closed'} busy={busy} onClose={onClose} />
        </div>
      </div>
    </ModalOverlay>
  );
}
