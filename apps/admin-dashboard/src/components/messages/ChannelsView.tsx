import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Link2, PlugZap, RefreshCw, Trash2 } from 'lucide-react';
import { SiFacebook, SiWhatsapp } from 'react-icons/si';
import { Card } from '@/components/ui/card';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { ConfirmDialog } from '@/components/data-table/dialogs';
import { DetailsTable } from '@/components/data-table/details-table';
import { StatusNote } from '@/components/data-table/status-note';
import { ChannelIcon, CHANNEL_LABEL } from '@/components/messages/ChannelIcon';
import { fetchChannels, fetchConnectUrl, finishConnect, removeChannel, type MetaChannel } from '@/lib/api/inbox-api';
import { errorMessage } from '@/lib/api/client';
import { useLastSeen } from '@/lib/last-seen';
import { notify } from '@/lib/notify';
import { CommentReplyCard } from '@/components/messages/CommentReplyCard';
import { PostRepliesCard } from '@/components/messages/PostRepliesCard';

const dateFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', year: 'numeric' });

const CONNECT_OPTIONS = [
  {
    kind: 'whatsapp' as const,
    icon: <SiWhatsapp className="w-5 h-5 text-[#25D366]" aria-hidden />,
    title: 'ربط واتساب',
    hint: 'رقم واتساب للأعمال: تظهر رسائل العملاء هنا ويُرد عليها من الصفحة.',
  },
  {
    kind: 'pages' as const,
    icon: <SiFacebook className="w-5 h-5 text-[#0866FF]" aria-hidden />,
    title: 'ربط فيسبوك وإنستجرام',
    hint: 'صفحة فيسبوك (ماسنجر) وحساب إنستجرام المربوط بها، في خطوة واحدة.',
  },
];

/** The «القنوات» tab of «الرسائل»: connect WhatsApp, Facebook and Instagram, see and remove them. */
export const ChannelsView: React.FC = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [reload, setReload] = useState(0);
  const { data: channels, error } = useLastSeen(`meta-channels:${reload}`, fetchChannels);
  const [opening, setOpening] = useState<string>('');
  const [removing, setRemoving] = useState<MetaChannel | null>(null);

  // Facebook sends the merchant back here with a code (or an error when they cancelled); the
  // signed-in dashboard finishes the connect for its own store, then cleans the address.
  const code = params.get('code');
  const state = params.get('state') ?? '';
  const cancelled = params.has('error');
  const [finishing, setFinishing] = useState(!!code);
  useEffect(() => {
    if (!code && !cancelled) return;
    navigate('/messages/channels', { replace: true });
    if (!code) return void notify.error('تم إلغاء الربط قبل اكتماله.');
    // The ads and confirmation connects return here too (one Facebook return address); the state names its kind.
    const kind = state.split('.')[1];
    const ads = kind === 'ads';
    finishConnect(code, state)
      .then(() => {
        if (kind === 'confirm') {
          notify.success('تم ربط رقم واتساب. اختره لتشغيل التأكيد.');
          navigate('/confirmation/official', { replace: true });
          return;
        }
        if (ads) {
          notify.success('تم ربط حساب الإعلانات بنجاح.');
          navigate('/ads/platforms?platform=meta', { replace: true });
          return;
        }
        notify.success('تم ربط القنوات بنجاح.');
        setReload((n) => n + 1);
      })
      .catch((e) => notify.error('تعذّر إكمال الربط', { description: errorMessage(e) }))
      .finally(() => setFinishing(false));
    // Runs once for the address Facebook returned to.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connect = async (kind: 'pages' | 'whatsapp') => {
    setOpening(kind);
    try {
      window.location.assign(await fetchConnectUrl(kind));
    } catch (e) {
      notify.error('تعذّر فتح صفحة الربط', { description: errorMessage(e) });
      setOpening('');
    }
  };

  const remove = async (c: MetaChannel) => {
    try {
      await removeChannel(c.id);
      notify.success('تم إلغاء ربط القناة');
      setReload((n) => n + 1);
    } catch (e) {
      notify.error('تعذّر إلغاء الربط', { description: errorMessage(e) });
    }
  };

  return (
    <div className="space-y-3">
      <Card icon={PlugZap} title="ربط قناة جديدة" description="اربط حسابات المتجر لتصل رسائل العملاء إلى صفحة الرسائل.">
        <div className="grid gap-2">
          {CONNECT_OPTIONS.map((o) => (
            <div key={o.kind} className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-[#C8C8C8] px-3 py-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                {o.icon}
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#333333]">{o.title}</p>
                  <p className="text-xs text-[#555555] mt-0.5">{o.hint}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void connect(o.kind)}
                disabled={!!opening || finishing}
                className="motion-micro motion-press inline-flex items-center gap-1.5 h-9 px-3 rounded-control text-xs bg-[#0F9D58] text-white hover:bg-[#0B5E3B] cursor-pointer disabled:opacity-50"
              >
                {opening === o.kind ? <DotsSpinner /> : <Link2 className="w-3.5 h-3.5" />}
                ربط
              </button>
            </div>
          ))}
        </div>
        <StatusNote tone="info" text="ستنتقل إلى فيسبوك لاختيار الصفحة أو الرقم والموافقة، ثم تعود إلى هذه الصفحة تلقائيًا." />
      </Card>

      <Card icon={Link2} title="القنوات المربوطة" description="القنوات التي تصل رسائلها إلى المتجر الآن.">
        {error && !channels ? (
          <p className="text-xs text-rose-700">{error}</p>
        ) : !channels ? (
          <div className="flex justify-center py-3">
            <DotsSpinner />
          </div>
        ) : channels.length === 0 ? (
          <p className="text-xs text-[#555555]">لا توجد قنوات مربوطة بعد.</p>
        ) : (
          <DetailsTable
            headers={['القناة', 'الاسم', 'الحالة', 'تاريخ الربط', 'إلغاء الربط']}
            rows={channels.map((c) => [
              <span className="inline-flex items-center gap-1.5">
                <ChannelIcon kind={c.kind} />
                {CHANNEL_LABEL[c.kind]}
              </span>,
              c.name || CHANNEL_LABEL[c.kind],
              c.status === 'connected' ? (
                <span className="text-[#15803D]">مربوطة</span>
              ) : (
                <button
                  type="button"
                  onClick={() => void connect(c.kind === 'whatsapp' ? 'whatsapp' : 'pages')}
                  className="motion-micro inline-flex items-center gap-1 text-amber-700 underline cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  تحتاج إعادة ربط
                </button>
              ),
              dateFmt.format(new Date(c.connectedAt)),
              <button
                type="button"
                onClick={() => setRemoving(c)}
                aria-label={`إلغاء ربط ${c.name}`}
                className="motion-micro p-1.5 rounded-icon bg-white text-rose-700 border border-rose-300 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>,
            ])}
          />
        )}
      </Card>

      <CommentReplyCard />

      <PostRepliesCard />

      <ConfirmDialog
        open={!!removing}
        title="إلغاء ربط القناة"
        description={removing ? `سيتوقف وصول رسائل «${removing.name}» وتُحذف محادثاتها من المتجر. يمكن ربطها مرة أخرى لاحقًا.` : ''}
        confirmLabel="إلغاء الربط"
        destructive
        doneMessage={false}
        onConfirm={() => {
          if (removing) void remove(removing);
          setRemoving(null);
        }}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
};
