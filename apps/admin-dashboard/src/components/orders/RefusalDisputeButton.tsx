import { useState } from 'react';
import { Undo2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/data-table';
import { disputeRefusal } from '@/lib/api/orders-api';
import { errorMessage } from '@/lib/api/client';
import { reportFailure } from '@/lib/api/records';
import { can } from '@/lib/api/session';
import { notify } from '@/lib/notify';
import type { FullOrder } from '@/types';

/**
 * On a refused order (owner, 2026-12-09): the merchant marks the refusal as the courier's
 * mistake, or takes the mark back. The refusal stays in the store's record; only the customer's
 * platform rating leaves it out.
 */
export function RefusalDisputeButton({ order }: { order: FullOrder }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (order.deliveryStatus !== 'delivery_refused' || !can('returns.manage')) return null;
  const disputed = !!order.refusalDisputed;
  const run = () => {
    setOpen(false);
    setBusy(true);
    disputeRefusal(order.id, !disputed)
      .then(() => notify.success(disputed ? 'عاد الرفض إلى تقييم العميل على المنصة' : 'سُجّل الرفض خطأً من المندوب'))
      .catch((e) => reportFailure(errorMessage(e)))
      .finally(() => setBusy(false));
  };
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => setOpen(true)}
        className="motion-micro self-start inline-flex items-center gap-1.5 h-8 px-3 rounded-control border border-[var(--c-line)] bg-[var(--c-surface)] text-xs text-[var(--c-text)] hover:border-[var(--c-line-strong)] cursor-pointer disabled:opacity-60"
      >
        <Undo2 className="w-4 h-4 text-[var(--c-muted)]" />
        {disputed ? 'إلغاء علامة خطأ المندوب' : 'الرفض خطأ من المندوب'}
      </button>
      <ConfirmDialog
        open={open}
        title={disputed ? 'إعادة الرفض إلى التقييم' : 'الرفض خطأ من المندوب'}
        description={
          disputed
            ? 'يعود هذا الرفض إلى تقييم العميل على المنصة.'
            : 'استخدمها حين لم يصل المندوب إلى العميل أو سجّل الرفض خطأً. يبقى الرفض في سجل متجرك، ولا يُحسب في تقييم العميل على المنصة.'
        }
        confirmLabel={disputed ? 'إعادة الرفض' : 'تسجيل خطأ المندوب'}
        doneMessage={false}
        onConfirm={run}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}
