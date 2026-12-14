import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { Field, inputCls } from '@/components/common/form';
import { addShippingCompany } from '@/lib/api/integrations-api';
import { notify } from '@/lib/notify';

/**
 * "إضافة جهة شحن" (owner, 2026-11-28): a shipping company (any number, each with its own
 * prices, policies and account) or a courier of the store (added to the one couriers list).
 */
export function AddShippingDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const presence = usePresence(open);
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
          aria-labelledby="add-shipping-title"
          dir="rtl"
          data-state={presence.state}
          className="motion-dialog bg-[var(--c-surface)] rounded-surface border border-[var(--c-line)] shadow-2xl max-w-md w-full overflow-hidden"
        >
          <Body closing={presence.state === 'closed'} onClose={onClose} />
        </div>
      </div>
    </ModalOverlay>
  );
}

function Body({ closing, onClose }: { closing: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!name.trim()) return setError('اكتب اسم شركة الشحن.');
    setSaving(true);
    const res = await addShippingCompany(name.trim());
    setSaving(false);
    if (res.error || !res.id) return void notify.error('تعذّر إضافة الشركة', { description: res.error });
    notify.success(`تمت إضافة ${name.trim()}`, { description: 'اضبط أسعارها ومحافظاتها وطريقة محاسبتها.' });
    onClose();
    navigate(`/shipping/${res.id}`);
  };

  return (
    <>
      <header className="p-4 border-b border-[var(--c-line)] bg-[var(--c-brand-soft)]">
        <h3 id="add-shipping-title" className="text-sm text-[var(--c-text)]">
          إضافة شركة شحن خاصة
        </h3>
        <p className="text-xs text-[var(--c-text-2)]">شركة تسلّمها الطلبات بأسعارها وسياساتها. الشركة التي لها ربط تلقائي تُربط من «شركات الشحن المربوطة بحسابك».</p>
      </header>
      <div className="p-4 space-y-3 text-xs">
        <Field label="اسم الشركة" error={error}>
          <input value={name} onChange={(e) => (setName(e.target.value), setError(''))} maxLength={80} placeholder="مثل: سريع للشحن" className={inputCls} autoFocus />
        </Field>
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
          إضافة الشركة
        </button>
      </footer>
    </>
  );
}
