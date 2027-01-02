import React, { useState } from 'react';
import { cn } from 'cn';
import { CirclePause, Link2, MessageSquareCheck, RefreshCw, Trash2 } from 'lucide-react';
import { BrandTile, FacebookIcon, WhatsAppIcon } from '@/components/common/BrandIcons';
import { Card } from '@/components/ui/card';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { ConfirmDialog } from '@/components/data-table/dialogs';
import { DetailsTable } from '@/components/data-table/details-table';
import { StatusNote } from '@/components/data-table/status-note';
import { ChannelIcon, CHANNEL_LABEL } from '@/components/messages/ChannelIcon';
import { META_AGE, fetchChannels, fetchConnectUrl, removeChannel, type MetaChannel } from '@/lib/api/inbox-api';
import { fetchOfficialConfirm, setOfficialConfirm } from '@/lib/api/whatsapp-api';
import { reportFailure } from '@/lib/api/records';
import { errorMessage } from '@/lib/api/client';
import { useLastSeen } from '@/lib/last-seen';
import { notify } from '@/lib/notify';

const dateFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric' });

const primaryBtn =
  'motion-micro motion-press inline-flex items-center gap-1.5 h-9 px-3 rounded-control text-xs font-bold bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] cursor-pointer disabled:opacity-50';
const smallBtn =
  'motion-micro motion-press inline-flex items-center justify-center gap-1.5 h-8 px-3 whitespace-nowrap rounded-control border border-[var(--c-line-strong)] bg-[var(--c-surface)] text-xs text-[var(--c-text)] cursor-pointer disabled:opacity-50';

/** The store's Meta channels, read again after a change here. */
function useChannels() {
  const [again, setAgain] = useState(0);
  const seen = useLastSeen('meta-channels', fetchChannels, { areas: ['meta'], again, maxAge: META_AGE });
  return { channels: seen.data ?? undefined, error: seen.error || undefined, onChanged: () => setAgain((n) => n + 1) };
}

/** Opens Meta's own login for one kind of connection; Meta returns to the dashboard (MetaReturnPage). */
async function openMeta(kind: 'pages' | 'whatsapp', setOpening: (k: string) => void) {
  setOpening(kind);
  try {
    window.location.assign(await fetchConnectUrl(kind));
  } catch (e) {
    notify.error('تعذّر فتح صفحة الربط', { description: errorMessage(e) });
    setOpening('');
  }
}

const statusCell = (c: MetaChannel, reconnect: () => void, opening: boolean) =>
  c.status === 'connected' ? (
    <span className="text-[var(--c-brand)]">مربوط</span>
  ) : (
    <button
      type="button"
      onClick={reconnect}
      disabled={opening}
      className="motion-micro inline-flex items-center gap-1 text-amber-700 underline cursor-pointer disabled:opacity-50"
    >
      <RefreshCw className="w-3 h-3" />
      يحتاج إعادة ربط
    </button>
  );

const removeCell = (c: MetaChannel, onRemove: (c: MetaChannel) => void) => (
  <button type="button" onClick={() => onRemove(c)} aria-label={`إلغاء ربط ${c.name}`} className={cn(smallBtn, 'text-rose-700 border-rose-300')}>
    <Trash2 className="w-3.5 h-3.5" />
    إلغاء الربط
  </button>
);

/** Removing a channel stops its messages and drops its chats; asked first. */
function RemoveDialog({ removing, onClose, onChanged }: { removing: MetaChannel | null; onClose: () => void; onChanged: () => void }) {
  return (
    <ConfirmDialog
      open={!!removing}
      title="إلغاء الربط"
      description={removing ? `سيتوقف وصول رسائل «${removing.name}» وتُحذف محادثاتها من المتجر، ولا يُرسل منه التأكيد. يمكن ربطه مرة أخرى لاحقًا.` : ''}
      confirmLabel="إلغاء الربط"
      destructive
      doneMessage={false}
      onConfirm={() => {
        const c = removing;
        onClose();
        if (!c) return;
        removeChannel(c.id)
          .then(() => {
            notify.success('تم إلغاء الربط');
            onChanged();
          })
          .catch((e) => notify.error('تعذّر إلغاء الربط', { description: errorMessage(e) }));
      }}
      onCancel={onClose}
    />
  );
}

function ListState({ channels, error, empty, children }: { channels?: MetaChannel[]; error?: string; empty: string; children: React.ReactNode }) {
  if (error && !channels) return <p className="text-xs text-rose-700">{error}</p>;
  if (!channels)
    return (
      <div className="flex justify-center py-3">
        <DotsSpinner />
      </div>
    );
  if (channels.length === 0) return <StatusNote tone="waiting" text={empty} />;
  return <>{children}</>;
}

const REVIEW: Record<string, string> = {
  PENDING: 'الإرسال يبدأ بعد موافقة Meta على رسالة التأكيد. حالة كل رسالة في «قوالب رسائل واتساب».',
  REJECTED: 'رفضت Meta رسالة التأكيد. السبب وما يمكن فعله في «قوالب رسائل واتساب».',
};

/**
 * Settings > رقم واتساب (owner, 2026-12-10: one connection): a number connected once reaches «رسائل
 * العملاء», and one of the numbers also sends the order messages.
 */
export const WhatsAppCard: React.FC = () => {
  const { channels, error, onChanged } = useChannels();
  const [opening, setOpening] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<MetaChannel | null>(null);
  const [stopping, setStopping] = useState(false);
  const numbers = channels?.filter((c) => c.kind === 'whatsapp');
  const sender = useLastSeen('wa-official', fetchOfficialConfirm, { areas: ['meta'], maxAge: META_AGE }).data;
  const review = sender?.channelId && sender.templateStatus !== 'APPROVED' ? (REVIEW[sender.templateStatus ?? ''] ?? REVIEW.PENDING) : '';
  const chooseNumber = (id: string | null) => {
    setBusy(true);
    void setOfficialConfirm(id)
      .then((e) => {
        if (e) return reportFailure(e);
        notify.success(id ? 'يُرسل التأكيد من هذا الرقم الآن' : 'توقف إرسال التأكيد من واتساب');
        onChanged();
      })
      .catch((e) => notify.error('تعذّر تغيير رقم التأكيد', { description: errorMessage(e) }))
      .finally(() => setBusy(false));
  };
  return (
    <Card
      iconNode={<BrandTile icon={WhatsAppIcon} />}
      title="واتساب"
      description="رقم واتساب للأعمال عبر Meta: رسائل العملاء تصل إلى «رسائل العملاء»، ورقم واحد يرسل تأكيد الطلبات."
    >
      <ListState channels={numbers} error={error} empty="لا يوجد رقم واتساب مربوط.">
        <DetailsTable
          headers={['الرقم', 'الحالة', 'تأكيد الطلبات', 'تاريخ الربط', 'إجراءات']}
          rows={(numbers ?? []).map((c) => [
            <span className="inline-flex items-center gap-1.5">
              <ChannelIcon kind="whatsapp" />
              {c.name}
            </span>,
            statusCell(c, () => void openMeta('whatsapp', setOpening), !!opening),
            c.confirmations ? (
              <span className={c.status === 'connected' ? 'text-[var(--c-brand)]' : 'text-amber-700'}>
                {c.status === 'connected' ? 'يُرسل منه التأكيد' : 'مختار للتأكيد، ويحتاج إعادة ربط'}
              </span>
            ) : (
              'لا يُرسل منه التأكيد'
            ),
            dateFmt.format(new Date(c.connectedAt)),
            <div className="flex flex-wrap items-center justify-center gap-2">
              {c.confirmations ? (
                <button type="button" className={smallBtn} disabled={busy} onClick={() => setStopping(true)}>
                  <CirclePause className="w-3.5 h-3.5" />
                  إيقاف التأكيد
                </button>
              ) : (
                <button type="button" className={smallBtn} disabled={busy || c.status !== 'connected'} onClick={() => chooseNumber(c.id)}>
                  <MessageSquareCheck className="w-3.5 h-3.5" />
                  استخدامه للتأكيد
                </button>
              )}
              {removeCell(c, setRemoving)}
            </div>,
          ])}
        />
      </ListState>
      {review && <StatusNote tone="waiting" text={review} />}
      <div>
        <button type="button" className={primaryBtn} disabled={!!opening} onClick={() => void openMeta('whatsapp', setOpening)}>
          {opening === 'whatsapp' ? <DotsSpinner /> : <Link2 className="w-3.5 h-3.5" />}
          {numbers?.length ? 'ربط رقم آخر' : 'ربط رقم واتساب'}
        </button>
      </div>
      <StatusNote tone="info" text="يفتح Meta لاختيار الرقم والموافقة على أذونات واتساب، ثم يعود إلى هذه الصفحة. الرقم الموجود على تطبيق واتساب للأعمال يبقى يعمل عليه." />
      <RemoveDialog removing={removing} onClose={() => setRemoving(null)} onChanged={onChanged} />
      <ConfirmDialog
        open={stopping}
        destructive
        title="إيقاف التأكيد من واتساب"
        description="تتوقف رسائل التأكيد والتذكير حتى يُختار رقم من جديد. يبقى الرقم مربوطًا برسائل العملاء."
        confirmLabel="إيقاف التأكيد"
        doneMessage={false}
        onConfirm={() => {
          setStopping(false);
          chooseNumber(null);
        }}
        onCancel={() => setStopping(false)}
      />
    </Card>
  );
};

/** Facebook pages (Messenger) and their Instagram accounts, connected together in one Meta login. */
export const SocialCard: React.FC = () => {
  const { channels, error, onChanged } = useChannels();
  const [opening, setOpening] = useState('');
  const [removing, setRemoving] = useState<MetaChannel | null>(null);
  const pages = channels?.filter((c) => c.kind !== 'whatsapp');
  return (
    <Card iconNode={<BrandTile icon={FacebookIcon} />} title="فيسبوك وإنستجرام" description="صفحة فيسبوك (ماسنجر) وحساب إنستجرام المربوط بها: الرسائل والتعليقات والرد التلقائي.">
      <ListState channels={pages} error={error} empty="لا توجد صفحة فيسبوك أو حساب إنستجرام مربوط.">
        <DetailsTable
          headers={['القناة', 'الاسم', 'الحالة', 'تاريخ الربط', 'إجراءات']}
          rows={(pages ?? []).map((c) => [
            <span className="inline-flex items-center gap-1.5">
              <ChannelIcon kind={c.kind} />
              {CHANNEL_LABEL[c.kind]}
            </span>,
            c.name || CHANNEL_LABEL[c.kind],
            statusCell(c, () => void openMeta('pages', setOpening), !!opening),
            dateFmt.format(new Date(c.connectedAt)),
            removeCell(c, setRemoving),
          ])}
        />
      </ListState>
      <div>
        <button type="button" className={primaryBtn} disabled={!!opening} onClick={() => void openMeta('pages', setOpening)}>
          {opening === 'pages' ? <DotsSpinner /> : <Link2 className="w-3.5 h-3.5" />}
          {pages?.length ? 'ربط صفحة أخرى' : 'ربط فيسبوك وإنستجرام'}
        </button>
      </div>
      <StatusNote tone="info" text="يفتح Meta لاختيار الصفحة وحساب إنستجرام والموافقة على أذونات الرسائل، ثم يعود إلى هذه الصفحة." />
      <RemoveDialog removing={removing} onClose={() => setRemoving(null)} onChanged={onChanged} />
    </Card>
  );
};
