import React, { useState } from 'react';
import { BadgeCheck, Phone } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { StatusNote } from '@/components/data-table';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { ConnectFirst } from '@/components/common/NeedsConnection';
import { setOfficialConfirm, type OfficialConfirm } from '@/lib/api/whatsapp-api';
import { reportFailure } from '@/lib/api/records';
import { notify } from '@/lib/notify';
import { MetaPricesBox } from './MetaPricesBox';

const REVIEW: Record<string, string> = {
  APPROVED: 'الرقم مربوط ووافقت Meta على رسالة التأكيد، والإرسال يعمل.',
  PENDING: 'الرقم مربوط، والإرسال يبدأ بعد موافقة Meta على رسالة التأكيد. حالة كل رسالة في تبويب «القوالب».',
  REJECTED: 'الرقم مربوط، لكن Meta رفضت رسالة التأكيد. السبب وما يمكن فعله في تبويب «القوالب».',
};

const btn = 'motion-micro motion-press inline-flex items-center gap-2 px-5 py-2.5 rounded-control text-sm font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

/**
 * The official WhatsApp way: confirmations from a number connected through Meta, sent as a template
 * Meta approves. The number is connected in «ربط القنوات» (one WhatsApp connect, owner 2026-12-10)
 * and chosen here or there.
 */
export const OfficialConfirmCard: React.FC<{ data?: OfficialConfirm; onChange: () => void; onDisconnect?: () => void }> = ({ data, onChange, onDisconnect }) => {
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const chosen = pick || data?.channels[0]?.id || '';
  const on = !!data?.channelId;

  const use = (id: string) => {
    setBusy(true);
    void setOfficialConfirm(id).then((error) => {
      setBusy(false);
      if (error) return reportFailure(error);
      notify.success('تم تشغيل التأكيد بالربط المعتمد');
      onChange();
    });
  };

  return (
    <Card icon={BadgeCheck} title="الربط المعتمد من Meta لواتساب" description="ترسل رسائل التأكيد من رقم مربوط رسميًا عبر Meta.">
      {!data ? (
        <DotsSpinner />
      ) : on ? (
        <div className="space-y-2.5">
          <div className="flex items-center gap-1.5 text-sm">
            <Phone className="w-4 h-4 shrink-0 text-[var(--c-brand)]" />
            <span className="text-[var(--c-text-2)]">الرقم المستخدم</span>
            <span className="font-bold text-[var(--c-text)]" dir="ltr">
              {data.channels.find((c) => c.id === data.channelId)?.name ?? ''}
            </span>
          </div>
          <StatusNote tone={data.templateStatus === 'APPROVED' ? 'success' : 'waiting'} text={REVIEW[data.templateStatus ?? ''] ?? REVIEW.PENDING} />
        </div>
      ) : (
        <>
          {data.channels.length === 0 && <ConnectFirst text="لا يوجد رقم واتساب مربوط. اربطه من «ربط القنوات»، ثم اختره هنا أو هناك لتأكيد الطلبات." />}
          {data.channels.length > 0 && (
            <div role="radiogroup" aria-label="رقم التأكيد" className="space-y-2">
              <span className="block text-sm font-bold text-[var(--c-text)]">رقم مربوط بالفعل عبر Meta، استخدمه للتأكيد</span>
              {data.channels.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={chosen === c.id}
                  onClick={() => setPick(c.id)}
                  className={`motion-micro w-full text-start px-3 py-2 rounded-control border text-sm cursor-pointer ${chosen === c.id ? 'border-[var(--c-brand)] bg-[var(--c-brand-soft)] text-[var(--c-brand)]' : 'border-[var(--c-line)] text-[var(--c-text)]'}`}
                >
                  {c.name}
                </button>
              ))}
              <button
                type="button"
                disabled={busy || !chosen}
                className={`${btn} bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)]`}
                onClick={() => use(chosen)}
              >
                استخدم هذا الرقم للتأكيد
              </button>
            </div>
          )}
        </>
      )}
      <MetaPricesBox />
      {/* The card's last row, at its left end in red (owner, 2026-12-10). */}
      {onDisconnect && (
        <div className="flex justify-end">
          <button type="button" className={`${btn} bg-rose-600 text-white hover:bg-rose-700`} onClick={onDisconnect}>
            فصل وتغيير الطريقة
          </button>
        </div>
      )}
    </Card>
  );
};
