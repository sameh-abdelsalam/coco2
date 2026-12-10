import React, { useState } from 'react';
import { BadgeCheck, Link2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { StatusNote } from '@/components/data-table';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { setOfficialConfirm, type OfficialConfirm } from '@/lib/api/whatsapp-api';
import { fetchConnectUrl } from '@/lib/api/inbox-api';
import { reportFailure } from '@/lib/api/records';
import { errorMessage } from '@/lib/api/client';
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
 * Meta approves. The number is connected here, for confirmations only; a number already connected
 * (for the inbox) can be used as it is.
 */
export const OfficialConfirmCard: React.FC<{ data?: OfficialConfirm; onChange: () => void }> = ({ data, onChange }) => {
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
  // Opens Meta's signup; Meta returns to /messages/channels, which sends the merchant back here.
  const connect = async () => {
    setBusy(true);
    try {
      window.location.assign(await fetchConnectUrl('confirm'));
    } catch (e) {
      setBusy(false);
      notify.error('تعذّر فتح ربط Meta', { description: errorMessage(e) });
    }
  };

  return (
    <Card icon={BadgeCheck} title="الربط المعتمد من Meta لواتساب" description="ترسل رسائل التأكيد من رقم مربوط رسميًا عبر Meta، دون حد يومي للرقم ودون خطر حظره.">
      {!data ? (
        <DotsSpinner />
      ) : on ? (
        <>
          <StatusNote
            tone={data.templateStatus === 'APPROVED' ? 'success' : 'waiting'}
            text={REVIEW[data.templateStatus ?? ''] ?? REVIEW.PENDING}
          />
          <p className="text-sm text-[#333333]">الرقم المستخدم: {data.channels.find((c) => c.id === data.channelId)?.name ?? ''}</p>
        </>
      ) : (
        <>
          {data.channels.length > 0 && (
            <div role="radiogroup" aria-label="رقم التأكيد" className="space-y-2">
              <span className="block text-sm font-bold text-[#333333]">رقم مربوط بالفعل عبر Meta، استخدمه للتأكيد</span>
              {data.channels.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={chosen === c.id}
                  onClick={() => setPick(c.id)}
                  className={`motion-micro w-full text-start px-3 py-2 rounded-control border text-sm cursor-pointer ${chosen === c.id ? 'border-[#0F9D58] bg-[#EAF7F0] text-[#0B5E3B]' : 'border-[#C8C8C8] text-[#333333]'}`}
                >
                  {c.name}
                </button>
              ))}
              <button type="button" disabled={busy || !chosen} className={`${btn} bg-[#0F9D58] text-white hover:bg-[#0B5E3B]`} onClick={() => use(chosen)}>
                استخدم هذا الرقم للتأكيد
              </button>
            </div>
          )}
          <div className="space-y-2">
            <span className="block text-xs text-[#555555]">
              يفتح ربط Meta ويُطلب فيه إذن إرسال رسائل واتساب فقط. الرقم المربوط هنا يُستخدم للتأكيد فقط، ولا يظهر في صندوق الرسائل إلا إذا رُبط من صفحة الرسائل.
            </span>
            <button
              type="button"
              disabled={busy}
              className={`${btn} ${data.channels.length ? 'border border-[#C8C8C8] text-[#333333] bg-white' : 'bg-[#0F9D58] text-white hover:bg-[#0B5E3B]'}`}
              onClick={() => void connect()}
            >
              <Link2 className="w-4 h-4" />
              {data.channels.length ? 'اربط رقمًا آخر عبر Meta' : 'اربط رقم واتساب عبر Meta'}
            </button>
          </div>
        </>
      )}
      <MetaPricesBox />
    </Card>
  );
};
