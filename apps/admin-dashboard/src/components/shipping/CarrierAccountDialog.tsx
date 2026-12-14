import { useState } from 'react';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { Chips, Field, FieldError, decimalDigits, inputCls, textareaCls, type FieldErrors } from '@/components/common/form';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { integrationsStore } from '@/lib/integrations-store';
import { recordCarrierAccount } from '@/lib/api/carrier-account-api';
import { ACCOUNT_CHANNELS, depositShortfall, usesBalance, type AccountAction } from '@/lib/carrier-billing';
import { formatMoney } from '@/lib/money';
import { notify } from '@/lib/notify';

type Kind = AccountAction['kind'];

const TITLES: Record<Kind, string> = {
  topup: 'إضافة رصيد لدى الشركة',
  payment: 'تسجيل دفع للشركة',
  adjust: 'تصحيح المبلغ',
};

/**
 * Records one movement on a shipping company's account: a top-up (prepaid, deposit), a payment
 * against what is owed, or a correction to match the company's own statement (with a reason).
 * The merchant sees the result before saving; nothing changes until "تأكيد".
 */
export function CarrierAccountDialog({ appId, kind, onClose }: { appId: string; kind: Kind | null; onClose: () => void }) {
  const presence = usePresence(kind);
  if (!presence.mounted) return null;
  return (
    <ModalOverlay onClose={onClose}>
      <div
        data-state={presence.state}
        className="motion-backdrop fixed inset-0 bg-[var(--c-text)]/40 flex items-center justify-center p-4 z-[100] backdrop-blur-sm"
        role="presentation"
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="carrier-account-title"
          dir="rtl"
          data-state={presence.state}
          className="motion-dialog bg-[var(--c-surface)] rounded-surface border border-[var(--c-line)] shadow-2xl max-w-md w-full overflow-hidden"
        >
          <Body appId={appId} kind={presence.value} closing={presence.state === 'closed'} onClose={onClose} />
        </div>
      </div>
    </ModalOverlay>
  );
}

function Body({ appId, kind, closing, onClose }: { appId: string; kind: Kind; closing: boolean; onClose: () => void }) {
  const app = integrationsStore.get(appId);
  const billing = app?.settings.billing;
  const balance = usesBalance(billing);
  const current = balance ? (billing?.balance ?? 0) : (billing?.owed ?? 0);
  const suggested = kind === 'payment' ? current : kind === 'topup' ? depositShortfall(billing) : current;
  const [amount, setAmount] = useState(suggested > 0 || kind === 'adjust' ? String(suggested) : '');
  const [channel, setChannel] = useState('');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  if (!app || !billing) return null;

  const value = Number(amount) || 0;
  const after = kind === 'topup' ? current + value : kind === 'payment' ? current - value : value;
  const name = app.name;

  const save = async () => {
    const e: FieldErrors = {};
    if (amount.trim() === '' || (kind !== 'adjust' && !(value > 0))) e.amount = 'اكتب المبلغ.';
    else if (kind === 'payment' && value > current) e.amount = `المبلغ أكبر من المستحق للشركة (${formatMoney(current)}).`;
    if (kind !== 'adjust' && !channel) e.channel = 'اختر طريقة الدفع.';
    if (kind === 'adjust' && !note.trim()) e.note = 'اكتب سبب التصحيح، مثل: مطابقة كشف حساب الشركة.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    const error = await recordCarrierAccount(appId, { kind, amount: value, channel: channel || undefined, reference: reference.trim(), note: note.trim() });
    setSaving(false);
    if (error) return void notify.error('تعذّر تسجيل الحركة', { description: error });
    if (kind === 'topup') notify.success(`تمت إضافة ${formatMoney(value)} إلى رصيد ${name}`, { description: `الرصيد الآن ${formatMoney(after)}` });
    else if (kind === 'payment') notify.success(`تم تسجيل دفع ${formatMoney(value)} إلى ${name}`, { description: `المتبقي المستحق ${formatMoney(after)}` });
    else notify.success(`تم تصحيح ${balance ? 'رصيد' : 'المبلغ المستحق إلى'} ${name}`, { description: `أصبح ${formatMoney(after)}` });
    onClose();
  };

  return (
    <>
      <header className="p-4 border-b border-[var(--c-line)] bg-[var(--c-brand-soft)]">
        <h3 id="carrier-account-title" className="text-sm text-[var(--c-text)]">
          {TITLES[kind]}
        </h3>
        <p className="text-xs text-[var(--c-text-2)]">
          {name}: {balance ? 'الرصيد الحالي' : 'المستحق حاليًا'} {formatMoney(current)}
        </p>
      </header>
      <div className="p-4 space-y-3 text-xs">
        <Field
          label={kind === 'adjust' ? (balance ? 'الرصيد الصحيح' : 'المبلغ المستحق الصحيح') : kind === 'topup' ? 'المبلغ المضاف' : 'المبلغ المدفوع'}
          hint={kind === 'adjust' ? 'اكتب المبلغ كما في كشف حساب الشركة، ويُسجَّل الفرق كحركة تصحيح.' : undefined}
          error={errors.amount}
        >
          <div className="relative">
            <input value={amount} onChange={(e) => setAmount(decimalDigits(e.target.value))} inputMode="decimal" placeholder="0" className={`${inputCls} pl-12`} autoFocus />
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[var(--c-text-2)]">ج.م</span>
          </div>
        </Field>
        {kind !== 'adjust' && (
          <div>
            <Chips label="طريقة الدفع" options={ACCOUNT_CHANNELS} value={channel} onChange={setChannel} />
            <FieldError message={errors.channel} />
          </div>
        )}
        {kind !== 'adjust' && (
          <Field label="رقم العملية أو الإيصال (اختياري)">
            <input value={reference} onChange={(e) => setReference(e.target.value)} dir="ltr" maxLength={120} className={inputCls} />
          </Field>
        )}
        <Field label={kind === 'adjust' ? 'سبب التصحيح' : 'ملاحظة (اختياري)'} error={errors.note}>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} className={textareaCls} />
        </Field>
        {amount.trim() !== '' && (
          <p className="rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)] p-2.5 text-[var(--c-text)]">
            {balance ? 'الرصيد' : 'المستحق للشركة'} بعد التسجيل: {formatMoney(after)}
          </p>
        )}
      </div>
      <footer className="px-4 py-3 border-t border-[var(--c-line)] bg-[var(--c-brand-soft)] flex justify-between gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={closing || saving}
          className="motion-micro motion-press px-4 py-2 rounded-control text-xs bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] cursor-pointer"
        >
          إلغاء
        </button>
        <button
          type="button"
          onClick={save}
          disabled={closing || saving}
          className="motion-micro motion-press inline-flex items-center gap-2 px-4 py-2 rounded-control text-xs bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] cursor-pointer disabled:opacity-60"
        >
          {saving && <DotsSpinner />}
          تأكيد
        </button>
      </footer>
    </>
  );
}
