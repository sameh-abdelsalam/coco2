import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, UserRound } from 'lucide-react';
import { cn } from 'cn';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { Field, inputCls } from '@/components/common/form';
import { integrationsStore } from '@/lib/integrations-store';
import { addShippingCompany, installApp } from '@/lib/api/integrations-api';
import { notify } from '@/lib/notify';

type Kind = 'company' | 'courier';

/**
 * "إضافة جهة شحن" (owner, 2026-11-28): a shipping company (any number, each with its own
 * prices, policies and account) or a courier of the store (added to the one couriers list).
 */
export function AddShippingDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const presence = usePresence(open);
  if (!presence.mounted) return null;
  return (
    <ModalOverlay>
      <div data-state={presence.state} className="motion-backdrop fixed inset-0 bg-[#33A4FA]/40 flex items-center justify-center p-4 z-[100] backdrop-blur-sm" role="presentation">
        <div
          role="dialog"
          aria-modal="true"
          dir="rtl"
          data-state={presence.state}
          className="motion-dialog bg-white rounded-surface border border-[#DEE0ED] shadow-2xl max-w-md w-full overflow-hidden"
        >
          <Body closing={presence.state === 'closed'} onClose={onClose} />
        </div>
      </div>
    </ModalOverlay>
  );
}

const KINDS: { id: Kind; label: string; text: string; icon: typeof Building2 }[] = [
  { id: 'company', label: 'شركة شحن', text: 'شركة تسلّمها الطلبات، لها أسعارها وسياساتها وحسابها.', icon: Building2 },
  { id: 'courier', label: 'مندوب', text: 'مندوب من مناديب المتجر، يُضاف إلى قائمة المناديب.', icon: UserRound },
];

function Body({ closing, onClose }: { closing: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const [kind, setKind] = useState<Kind>('company');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (kind === 'company') {
      if (!name.trim()) return setError('اكتب اسم شركة الشحن.');
      setSaving(true);
      const res = await addShippingCompany(name.trim());
      setSaving(false);
      if (res.error || !res.id) return void notify.error('تعذّر إضافة الشركة', { description: res.error });
      notify.success(`تمت إضافة ${name.trim()}`, { description: 'اضبط أسعارها ومحافظاتها وطريقة محاسبتها.' });
      onClose();
      navigate(`/shipping/${res.id}`);
      return;
    }
    const couriers = integrationsStore.get('own_couriers');
    if (couriers && !couriers.installed) {
      setSaving(true);
      const err = await installApp(couriers);
      setSaving(false);
      if (err) return void notify.error('تعذّر تفعيل مناديب المتجر', { description: err });
    }
    onClose();
    navigate('/shipping/own_couriers?add=1');
  };

  return (
    <>
      <header className="p-4 border-b border-[#DEE0ED] bg-[#F1F2F8]">
        <h3 className="text-sm text-[#252943]">إضافة جهة شحن</h3>
        <p className="text-xs text-[#252943]">كل محافظة تشحنها جهة واحدة مفعّلة، فيعرف المتجر السعر الصحيح.</p>
      </header>
      <div className="p-4 space-y-3 text-xs">
        <div className="grid grid-cols-2 gap-2">
          {KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              onClick={() => setKind(k.id)}
              aria-pressed={kind === k.id}
              className={cn(
                'motion-micro motion-press p-3 rounded-container border text-right cursor-pointer space-y-1',
                kind === k.id ? 'border-[#C9E825] bg-[#F1F2F8]' : 'border-[#33A4FA] bg-white',
              )}
            >
              <k.icon className="w-4 h-4 text-[#252943]" />
              <span className="block text-sm text-[#252943]">{k.label}</span>
              <span className="block text-[11px] text-[#252943] leading-relaxed">{k.text}</span>
            </button>
          ))}
        </div>
        {kind === 'company' && (
          <Field label="اسم الشركة" error={error}>
            <input value={name} onChange={(e) => (setName(e.target.value), setError(''))} maxLength={80} placeholder="مثل: سريع للشحن" className={inputCls} autoFocus />
          </Field>
        )}
      </div>
      <footer className="px-4 py-3 border-t border-[#DEE0ED] bg-[#F1F2F8] flex justify-between gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={closing || saving}
          className="motion-micro motion-press px-4 py-2 rounded-control text-xs bg-white border border-[#33A4FA] text-[#252943] cursor-pointer"
        >
          إلغاء
        </button>
        <button
          type="button"
          onClick={save}
          disabled={closing || saving}
          className="motion-micro motion-press inline-flex items-center gap-2 px-4 py-2 rounded-control text-xs bg-[#3A4EFB] text-white hover:bg-[#33A4FA] cursor-pointer disabled:opacity-60"
        >
          {saving && <DotsSpinner />}
          {kind === 'company' ? 'إضافة الشركة' : 'متابعة إلى المناديب'}
        </button>
      </footer>
    </>
  );
}
