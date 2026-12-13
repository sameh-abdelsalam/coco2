import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Link2Off, ShieldCheck, Smartphone } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { StatusPill } from '@/components/common/StatusPill';
import { CopyField } from '@/components/common/CopyField';
import { Field, inputCls } from '@/components/common/form';
import { ConfirmDialog } from '@/components/data-table';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { errorMessage } from '@/lib/api/client';
import { latinDigits } from '@/lib/csv';
import { confirmLink, startLink, unlinkManager, type LinkStart, type ManagerAuthStatus, type ManagerLink } from '@/lib/api/manager-auth-api';
import { notify } from '@/lib/notify';

const STEPS = [
  'ثبّت على هاتفك تطبيق Google Authenticator أو أي تطبيق مصادقة آخر.',
  'اضغط «ابدأ الربط» وامسح الرمز من التطبيق.',
  'اكتب الكود المكون من 6 أرقام الظاهر في التطبيق لتأكيد الربط.',
];

const linkState = (m: ManagerLink) => (m.locked ? 'موقوف مؤقتًا بعد 5 محاولات خاطئة' : m.status === 'active' ? 'مفعّل' : 'في انتظار التأكيد');

/**
 * The owner links an authenticator app (QR code, then the first code) and sees every linked
 * manager, with unlinking for a lost phone or a relink. The secret is shown only during linking.
 */
export function LinkAppCard({ status, onChanged }: { status: ManagerAuthStatus; onChanged: () => void }) {
  const [link, setLink] = useState<LinkStart | null>(null);
  const [qr, setQr] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [unlinking, setUnlinking] = useState<ManagerLink | null>(null);

  useEffect(() => {
    if (!link) return setQr('');
    let live = true;
    QRCode.toDataURL(link.otpauthUri, { margin: 1, width: 220 })
      .then((url) => live && setQr(url))
      .catch(() => live && setQr(''));
    return () => {
      live = false;
    };
  }, [link]);

  const begin = async () => {
    setBusy(true);
    try {
      setLink(await startLink());
      setCode('');
      setError('');
    } catch (e) {
      notify.error('تعذّر بدء الربط', { description: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (code.length !== 6) return setError('الكود 6 أرقام.');
    setBusy(true);
    try {
      const res = await confirmLink(code);
      notify.success(res.message);
      setLink(null); // the secret leaves memory once linked
      onChanged();
    } catch (e) {
      setError(errorMessage(e));
      notify.error('تعذّر تأكيد الربط', { description: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  const unlink = async (m: ManagerLink) => {
    try {
      const res = await unlinkManager(m.userId);
      notify.success(res.message);
      if (m.status === 'pending') setLink(null);
      onChanged();
    } catch (e) {
      notify.error('تعذّر إلغاء الربط', { description: errorMessage(e) });
    }
  };

  const active = status.me === 'active';
  const managers = status.managers ?? [];

  return (
    <Card
      icon={ShieldCheck}
      title="ربط تطبيق المصادقة"
      description="بعد الربط، لا ينفذ الموظف حذفًا أو ردًا للمبلغ أو إعادة فتح طلب إلا بكود من تطبيق المدير، ويُسجَّل كل طلب موافقة."
      aside={<StatusPill ok={active} okText="مربوط" badText="غير مربوط" />}
    >
      {!active && !link && (
        <div className="space-y-3">
          <ol className="space-y-1.5 text-xs text-[var(--c-text-2)] leading-relaxed list-decimal pr-4">
            {STEPS.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <button
            type="button"
            onClick={begin}
            disabled={busy}
            className="motion-micro motion-press inline-flex items-center gap-2 px-5 py-2.5 rounded-control bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] text-sm font-bold cursor-pointer disabled:opacity-60"
          >
            {busy ? <DotsSpinner /> : <Smartphone className="w-4 h-4" />}
            ابدأ الربط
          </button>
        </div>
      )}

      {link && (
        <div className="motion-enter grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-4 items-start">
          <div className="justify-self-center p-2 bg-[var(--c-surface)] border border-[var(--c-line)] rounded-container">
            {qr ? (
              <img src={qr} alt="رمز ربط تطبيق المصادقة" width={220} height={220} />
            ) : (
              <div className="w-[220px] h-[220px] flex items-center justify-center">
                <DotsSpinner />
              </div>
            )}
          </div>
          <div className="space-y-3 min-w-0">
            <p className="text-xs text-[var(--c-text-2)] leading-relaxed">
              امسح الرمز من تطبيق المصادقة. إذا تعذّر المسح، أضف حسابًا جديدًا في التطبيق والصق المفتاح التالي. لا يظهر المفتاح مرة أخرى بعد الربط.
            </p>
            <CopyField value={link.secret} label="المفتاح السري لتطبيق المصادقة" />
            <Field label="الكود الظاهر في التطبيق" error={error}>
              <input
                value={code}
                onChange={(e) => {
                  setCode(latinDigits(e.target.value).replace(/\D/g, '').slice(0, 6));
                  setError('');
                }}
                inputMode="numeric"
                autoComplete="one-time-code"
                dir="ltr"
                className={`${inputCls} text-center tracking-[0.3em] font-mono`}
              />
            </Field>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={confirm}
                disabled={busy}
                className="motion-micro motion-press inline-flex items-center gap-2 px-5 py-2.5 rounded-control bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                {busy && <DotsSpinner />}
                تأكيد الربط
              </button>
              <button
                type="button"
                onClick={() => setLink(null)}
                disabled={busy}
                className="motion-micro motion-press px-5 py-2.5 rounded-control bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] hover:bg-[var(--c-brand-soft)] text-sm font-bold cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {active && (
        <p className="text-xs text-[var(--c-text-2)] leading-relaxed">
          تطبيق المصادقة على هاتفك مربوط. عند طلب موظف لإجراء محمي، أعطه الكود الظاهر الآن في التطبيق. الكود الواحد يوافق على نوع واحد من الإجراءات لموظف واحد أثناء صلاحيته.
        </p>
      )}

      {managers.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-bold text-[var(--c-text)]">المديرون المربوطون</h3>
          <ul className="divide-y divide-[var(--c-line)] border border-[var(--c-line)] rounded-container">
            {managers.map((m) => (
              <li key={m.userId} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-[var(--c-text)] truncate">{m.name}</span>
                  <span className={m.locked ? 'text-[11px] text-rose-600' : 'text-[11px] text-[var(--c-muted)]'}>{linkState(m)}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setUnlinking(m)}
                  className="motion-micro motion-press shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control border border-rose-300 bg-[var(--c-surface)] text-rose-700 text-xs font-bold hover:bg-rose-50 cursor-pointer"
                >
                  <Link2Off className="w-3.5 h-3.5" />
                  إلغاء الربط
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ConfirmDialog
        open={!!unlinking}
        title="إلغاء ربط تطبيق المصادقة"
        description={`سيُلغى ربط تطبيق «${unlinking?.name ?? ''}». إذا لم يبق مدير مربوط، تبقى الإجراءات المحمية لمالك المتجر وحده.`}
        confirmLabel="إلغاء الربط"
        destructive
        doneMessage={false}
        onConfirm={() => {
          if (unlinking) void unlink(unlinking);
          setUnlinking(null);
        }}
        onCancel={() => setUnlinking(null)}
      />
    </Card>
  );
}
