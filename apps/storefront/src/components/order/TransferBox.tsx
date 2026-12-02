import React, { useState } from 'react';
import { AlertCircle, Clock, Copy, Check, Smartphone } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { formatEGP } from '../../koko/money';
import { sendTransferReference } from '../../services/orderService';
import { validateEgyptianPhone } from '../../utils/validation';
import { latinDigits } from '../../utils/latin-digits';

interface TransferBoxProps {
  orderNumber: string;
  phone: string;
  amount: number;
  accounts: string[];
  paymentName: string;
  transferBy?: string;
  /** True when the transfer's time passed and it did not arrive; the customer may send the numbers again. */
  failed?: boolean;
  /** Called after the transaction number was accepted, to read the order again. */
  onSent: () => void;
}

const formatDeadline = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('ar-EG-u-nu-latn', { weekday: 'long', hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'long' });
};

/** The amount to transfer, where to, the deadline, the sender number and the transaction number. */
export const TransferBox: React.FC<TransferBoxProps> = ({ orderNumber, phone, amount, accounts, paymentName, transferBy, failed, onSent }) => {
  const { showToast } = useToast();
  const [reference, setReference] = useState('');
  const [senderPhone, setSenderPhone] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState('');

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setTimeout(() => setCopied(''), 2000);
    } catch {
      showToast('تعذر النسخ، انسخ الرقم يدويًا', 'warning');
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reference.trim()) {
      setError('اكتب رقم عملية التحويل كما في رسالة التحويل.');
      return;
    }
    if (senderPhone.trim() && !validateEgyptianPhone(senderPhone).isValid) {
      setError('اكتب الرقم الذي حوّلت منه صحيحًا، مثل 01012345678.');
      return;
    }
    setSending(true);
    setError(null);
    try {
      const res = await sendTransferReference(orderNumber, phone, reference.trim(), senderPhone.trim());
      showToast(res.message, 'success');
      onSent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إرسال رقم العملية، حاول مرة أخرى.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={`p-5 rounded-2xl bg-[#131314] border space-y-4 text-right ${failed ? 'border-red-500/40' : 'border-[#d8f946]/30'}`}>
      <h3 className={`text-sm font-bold border-b border-white/5 pb-2 flex items-center gap-2 ${failed ? 'text-red-400' : 'text-[#d8f946]'}`}>
        <Smartphone className="w-4 h-4" />
        <span>{failed ? 'لم يصل التحويل بعد، يمكنك إرسال رقم العملية مرة أخرى' : 'خطوة التحويل لتأكيد الطلب'}</span>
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
          <div key={acc} className="flex items-center gap-2">
            <span>
              رقم التحويل: <span className="font-mono font-bold text-white tracking-wider">{acc}</span>
            </span>
            <button type="button" onClick={() => copy(acc)} title="نسخ الرقم" className="p-1 rounded-lg bg-white/5 hover:bg-white/10 text-neutral-300 cursor-pointer">
              {copied === acc ? <Check className="w-3.5 h-3.5 text-[#d8f946]" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        ))}
        {transferBy && (
          <div className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-400" />
            <span>
              آخر موعد للتحويل: <span className="font-semibold text-white">{formatDeadline(transferBy)}</span>
            </span>
          </div>
        )}
      </div>

      <form onSubmit={submit} className="space-y-3">
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-neutral-300 block">الرقم الذي حوّلت منه (اختياري)</label>
          <input
            type="tel"
            value={senderPhone}
            onChange={(e) => setSenderPhone(latinDigits(e.target.value))}
            placeholder="01xxxxxxxxx"
            dir="ltr"
            className="w-full px-3 py-2.5 rounded-xl bg-[#171719] border border-white/10 text-white text-xs sm:text-sm text-right focus:outline-none focus:border-[#d8f946] font-mono"
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-neutral-300 block">رقم العملية / الرقم المرجعي للتحويل</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={reference}
              onChange={(e) => setReference(latinDigits(e.target.value))}
              placeholder="الرقم المذكور في رسالة التحويل"
              className="flex-1 px-3 py-2.5 rounded-xl bg-[#171719] border border-white/10 text-white text-xs sm:text-sm focus:outline-none focus:border-[#d8f946] font-mono"
            />
            <button
              type="submit"
              disabled={sending}
              className="px-4 py-2 rounded-xl bg-[#d8f946] hover:bg-[#c2e438] text-black font-bold text-xs transition-colors shrink-0 cursor-pointer disabled:opacity-50"
            >
              {sending ? 'جاري الإرسال...' : 'تأكيد التحويل'}
            </button>
          </div>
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
