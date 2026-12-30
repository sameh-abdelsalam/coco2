import { canEdit } from '@/lib/permissions';
import { useState } from 'react';
import { Ban, ShieldCheck } from 'lucide-react';
import { ConfirmDialog } from '@/components/data-table';
import { detailsDangerBtn, detailsSecondaryBtn } from '@/components/common/details-header';
import { inputCls } from '@/components/common/form';
import { saveCustomer, type Customer } from '@/lib/customers-store';
import { notify } from '@/lib/notify';

/**
 * Block or unblock a customer in one tap, with the reason (owner, 2026-12-01). Shown on the
 * customer's page and on the order's page. A blocked number cannot order from the store, as the
 * main or the extra number; an automatic block (too many refusals) is lifted by the rating only.
 */
export function BlockCustomerButton({ customer: c }: { customer: Customer }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const blocked = !!c.blocked;
  // Blocked by the rating (too many refusals), not by hand: nothing to unblock here.
  if (!canEdit('customers') || (!blocked && c.rating?.tier === 'blocked')) return null;

  const save = async () => {
    setOpen(false);
    // The same fields the customer's edit page saves.
    const error = await saveCustomer(c.id, {
      name: c.name,
      phone: c.phone,
      altPhone: c.altPhone || undefined,
      hasWhatsApp: c.hasWhatsApp,
      governorate: c.governorate,
      address: c.address,
      notes: c.notes || undefined,
      blocked: !blocked,
      blockedReason: blocked ? '' : reason.trim(),
    });
    if (error) notify.error(blocked ? 'تعذّر فك الحظر' : 'تعذّر حظر العميل', { description: error });
    else notify.success(blocked ? `تم فك حظر ${c.name}` : `تم حظر ${c.name}`);
    setReason('');
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={blocked ? detailsSecondaryBtn : detailsDangerBtn}>
        {blocked ? <ShieldCheck className="w-3.5 h-3.5" /> : <Ban className="w-3.5 h-3.5" />}
        {blocked ? 'فك الحظر' : 'حظر العميل'}
      </button>
      <ConfirmDialog
        open={open}
        destructive={!blocked}
        title={blocked ? `فك حظر ${c.name}` : `حظر ${c.name}`}
        description={
          blocked ? (
            <>يستطيع العميل الطلب من المتجر مرة أخرى برقمه {c.phone}.</>
          ) : (
            <span className="flex flex-col gap-2">
              <span>لن يستطيع العميل الطلب من المتجر برقمه الأساسي أو الإضافي، وتظهر علامة عليه في الطلبات.</span>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                aria-label="سبب الحظر (اختياري)"
                placeholder="سبب الحظر (اختياري)، مثل: طلبات وهمية"
                className={inputCls}
              />
            </span>
          )
        }
        confirmLabel={blocked ? 'فك الحظر' : 'حظر العميل'}
        doneMessage={false}
        onConfirm={() => void save()}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}
