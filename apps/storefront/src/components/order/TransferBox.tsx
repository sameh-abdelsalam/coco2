import React, { useState } from 'react';
import { AlertCircle, Clock, Smartphone } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { formatEGP } from '../../koko/money';
import { sendTransferReference } from '../../services/orderService';

interface TransferBoxProps {
  orderNumber: string;
  phone: string;
  amount: number;
  accounts: string[];
  paymentName: string;
  transferBy?: string;
  /** Called after the transaction number was accepted, to read the order again. */
  onSent: () => void;
}

const formatDeadline = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString('ar-EG-u-nu-latn', { weekday: 'long', hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'long' });
};

/** The amount to transfer, where to, the deadline, and the field for the transaction number. */
export const TransferBox: React.FC<TransferBoxProps> = ({ orderNumber, phone, amount, accounts, paymentName, transferBy, onSent }) => {
  const { showToast } = useToast();
  const [reference, setReference] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reference.trim()) {
      setError('اكتب رقم عملية التحويل كما في رسالة التحويل.');
      return;
    }
    setSending(true);
    setError(null);
    try {
      const res = await sendTransferReference(orderNumber, phone, reference.trim());
      showToast(res.message, 'success');
      onSent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إرسال رقم العملية، حاول مرة أخرى.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="p-5 rounded-2xl bg-[#131314] border border-[#d8f946]/30 space-y-4 text-right">
      <h3 className="text-sm font-bold text-[#d8f946] border-b border-white/5 pb-2 flex items-center gap-2">
        <Smartphone className="w-4 h-4" />
        <span>خطوة التحويل لتأكيد الطلب</span>
      </h3>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm text-neutral-300">
        <div>
          المبلغ المطلوب تحويله: <span className="font-extrabold text-[#d8f946]">{formatEGP(amount)}</span>
        </div>
        {paymentName && (
          <div>
            وسيلة التحويل: <span className="font-semibold text-white">{paymentName}</span>
          </div>
        )}
        {accounts.map((acc) => (
          <div key={acc}>
            رقم التحويل: <span className="font-mono font-bold text-white tracking-wider">{acc}</span>
          </div>
        ))}
        {transferBy && (
          <div className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-400" />
            <span>آخر موعد للتحويل: <span className="font-semibold text-white">{formatDeadline(transferBy)}</span></span>
          </div>
        )}
      </div>

      <form onSubmit={submit} className="space-y-2">
        <label className="text-xs font-semibold text-neutral-300 block">
          رقم العملية / الرقم المرجعي للتحويل
        </label>
        <div className="flex gap-2">
          <input
            type="text"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="الرقم المذكور في رسالة التحويل"
            className="flex-1 px-3 py-2.5 rounded-xl bg-[#171719] border border-white/10 text-white text-xs sm:text-sm focus:outline-none focus:border-[#d8f946] font-mono"
          />
          <button
            type="submit"
            disabled={sending}
            className="px-4 py-2 rounded-xl bg-[#d8f946] hover:bg-[#c2e438] text-black font-bold text-xs transition-colors shrink-0 cursor-pointer disabled:opacity-50"
          >
            {sending ? 'جاري الإرسال...' : 'إرسال رقم العملية'}
          </button>
        </div>
        {error && (
          <p className="text-[11px] text-red-400 flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5" />
            <span>{error}</span>
          </p>
        )}
        <p className="text-[11px] text-neutral-500">يتم التحقق من التحويل تلقائيًا، وتتحدث حالة الطلب في هذه الصفحة.</p>
      </form>
    </div>
  );
};
