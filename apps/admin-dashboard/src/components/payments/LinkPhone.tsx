import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Smartphone } from 'lucide-react';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { errorMessage } from '@/lib/api/client';
import { currentUser } from '@/lib/api/session';
import { startPhoneLink, usePayGateway } from '@/lib/api/pay-gateway-api';
import { notify } from '@/lib/notify';

const btn =
  'motion-micro motion-press inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-control bg-[var(--c-brand)] text-[var(--c-on-brand)] text-xs font-bold hover:bg-[var(--c-brand-hover)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

/** Links a phone (owner only): a code to scan from the CoCo Pay app, or a button when this is that phone. It closes by itself once the phone is linked. */
export function LinkPhone() {
  const { devices } = usePayGateway();
  const [link, setLink] = useState<{ url: string; qr: string; ends: number; had: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const count = devices.length;
  const linked = !!link && count > link.had;
  useEffect(() => {
    if (!linked) return;
    setLink(null);
    notify.success('تم ربط الهاتف', { description: 'أكمل الإعداد من التطبيق: قراءة الرسائل واختيار الجهات.' });
  }, [linked]);
  useEffect(() => {
    if (!link) return;
    const t = window.setTimeout(() => setLink(null), Math.max(link.ends - Date.now(), 0));
    return () => window.clearTimeout(t);
  }, [link]);

  if (currentUser()?.role !== 'owner') return <p className="text-xs text-[var(--c-text-2)]">ربط الهاتف متاح لمالك المتجر.</p>;

  const begin = async () => {
    setBusy(true);
    try {
      const made = await startPhoneLink();
      setLink({ url: made.link, qr: await QRCode.toDataURL(made.link, { margin: 1, width: 220 }), ends: new Date(made.expiresAt).getTime(), had: count });
    } catch (e) {
      notify.error('تعذّر بدء الربط', { description: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  if (!link)
    return (
      <button type="button" onClick={() => void begin()} disabled={busy} className={btn}>
        {busy ? <DotsSpinner /> : <Smartphone className="w-4 h-4" />}
        ربط هاتف
      </button>
    );
  return (
    <div className="space-y-3 text-xs text-[var(--c-text-2)] leading-relaxed">
      <p>افتح تطبيق CoCo Pay على هاتف المحفظة واضغط «تصوير الكود». يعمل الكود مرة واحدة خلال 10 دقائق.</p>
      <img src={link.qr} alt="كود ربط الهاتف" width={220} height={220} className="rounded-container" />
      <p>هل تفتح لوحة التحكم من هاتف المحفظة نفسه؟</p>
      <a href={link.url} target="_blank" rel="noreferrer" className={btn}>
        <Smartphone className="w-4 h-4" />
        ربط هذا الهاتف
      </a>
    </div>
  );
}
