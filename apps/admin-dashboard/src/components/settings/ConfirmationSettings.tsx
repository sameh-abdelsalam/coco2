import { useNavigate } from 'react-router-dom';
import { META_AGE } from '@/lib/api/inbox-api';
import React, { useCallback, useEffect, useState } from 'react';
import { CONFIRMATION_NEEDS_MERCHANT } from '@/lib/order-flow/confirmation';
import { useOrdersMatching } from '@/components/orders/use-orders-matching';
import { ConfirmDialog, StatusNote } from '@/components/data-table';
import { fetchOfficialConfirm, setOfficialConfirm, refreshWhatsApp, unlinkWhatsApp, useWhatsApp, whatsappReady } from '@/lib/api/whatsapp-api';
import { useLastSeen } from '@/lib/last-seen';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { reportFailure } from '@/lib/api/records';
import { notify } from '@/lib/notify';
import type { StoreSettings, WAMessages } from '@/lib/settings-store';
import { ConfirmReminderStep } from './confirmation/WAMessagesCards';
import { SettingsSteps } from '@/components/common/SettingsSteps';
import { WATemplatesCards } from './confirmation/WATemplatesCards';
import { NoMarkupBanner } from './confirmation/NoMarkupBanner';
import { WhatsAppQrDialog } from './whatsapp/WhatsAppQrDialog';
import { Bullets } from './confirmation/confirmation-parts';
import { LinkNumberCard } from './confirmation/LinkNumberCard';
import { OfficialConfirmCard } from './confirmation/OfficialConfirmCard';
import { WAY_NAMES, type ConfirmWay } from './confirmation/confirm-ways';
import { ConfirmationMessagesCard } from './confirmation/ConfirmationMessagesCard';
import { MessageLogCard } from './confirmation/MessageLogCard';
import { HowItWorksCard, LimitsCard } from './confirmation/HowItWorksCards';
import { ConfirmationRulesCards } from './confirmation/ConfirmationRulesCards';
import { ConnectFirst } from '@/components/common/NeedsConnection';
import type { SectionOf } from '@/lib/section-save';
import type { ConfirmTab } from '@/components/confirmation/ConfirmationPage';

type Confirmation = StoreSettings['confirmation'];

/** Order confirmation over WhatsApp: link the number, sending rules, how it works, and limits. */
export const ConfirmationSettings: React.FC<{
  c: Confirmation;
  /** What the server holds, for the closed heads of the steps. */
  was: Pick<StoreSettings, 'confirmation' | 'waMessages'>;
  set: (p: Partial<Confirmation>) => void;
  storeName: string;
  /** Asks the settings page for the save row of one container here. */
  section: SectionOf<Confirmation>;
  /** The way's own page; none is the page that chooses. */
  way?: ConfirmWay;
  /** The open top tab (owner 2026-12-10): the number, the sending settings, or the messages and their review. */
  tab: ConfirmTab;
  /** The customer's WhatsApp messages (official way). */
  wa: WAMessages;
  setWa: (p: Partial<WAMessages>) => void;
  waSection: SectionOf<WAMessages>;
  /** Drawn under the link card in the guided setup: only the settings, without the page's banner, log and link reminder. */
  inSetup?: boolean;
}> = ({ c, was, set, storeName, section, way, tab, wa: waMsgs, setWa, waSection, inSetup }) => {
  const navigate = useNavigate();
  // New orders, read from the server (the dashboard holds only the orders it has read).
  const newOrders = useOrdersMatching('deliveryStatus=new');
  const [qrOpen, setQrOpen] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const wa = useWhatsApp();
  const connected = whatsappReady(wa);
  const closeQr = useCallback(() => setQrOpen(false), []);
  // The official way; only one of the two ways sends confirmations at a time.
  const [again, setAgain] = useState(0);
  const officialState = useLastSeen('wa-official', () => fetchOfficialConfirm(), { areas: ['meta'], again: again + (wa.linked ? 1000 : 0), maxAge: META_AGE });
  const official = officialState.data;
  const officialOn = !!official?.channelId;
  // The connected way (from the server) locks the other until it is removed (owner 2026-12-06).
  const live: ConfirmWay | '' = officialOn ? 'official' : wa.linked ? 'quick' : '';
  const wayName = (w: ConfirmWay) => WAY_NAMES[w];
  const [confirmChange, setConfirmChange] = useState(false);

  // The number's status is read when the page opens and again after the QR window closes.
  useEffect(() => {
    if (!qrOpen) void refreshWhatsApp();
  }, [qrOpen]);

  // Orders waiting for a manual confirmation
  const waiting = newOrders.filter((o) => o.deliveryStatus === 'new' && CONFIRMATION_NEEDS_MERCHANT.includes(o.confirmation?.state ?? 'manual'));

  const changeBtn =
    'motion-micro motion-press inline-flex items-center gap-2 px-4 py-2 rounded-control border border-[var(--c-line)] bg-[var(--c-surface)] text-sm font-bold text-[var(--c-text)] cursor-pointer';

  /** What ends the wait for the customer's reply: the no-reply alert, and the automatic cancel when it is on. */
  const { replyHours, replyAt, autoCancelHours, autoCancelAt } = was.confirmation;
  const waitingEnds = [{ hours: replyHours ?? 6, at: replyAt }, ...(autoCancelHours > 0 ? [{ hours: autoCancelHours, at: autoCancelAt }] : [])];
  return (
    <div className="space-y-3">
      {way === 'official' && !inSetup && <NoMarkupBanner />}
      {tab === 'connect' && way && live && live !== way && (
        <StatusNote tone="waiting" text={`التأكيد يعمل الآن بطريقة «${wayName(live)}». افصلها من صفحتها أولًا لاستخدام هذه الطريقة.`} />
      )}
      {tab === 'connect' && way === 'quick' && live === way && (
        <div className="flex justify-end">
          <button type="button" className={changeBtn} onClick={() => setConfirmChange(true)}>
            فصل وتغيير الطريقة
          </button>
        </div>
      )}
      {tab === 'connect' && way === 'quick' && live !== 'official' && (
        <LinkNumberCard
          c={c}
          set={set}
          storeName={storeName}
          wa={wa}
          connected={connected}
          waiting={waiting}
          onOpenQr={() => setQrOpen(true)}
          onUnlink={() => setConfirmUnlink(true)}
          section={section('number', ['numberAge'])}
        />
      )}
      {tab === 'connect' && way === 'official' && live !== 'quick' && (
        <OfficialConfirmCard data={official ?? undefined} onChange={() => setAgain((n) => n + 1)} onDisconnect={live === way ? () => setConfirmChange(true) : undefined} />
      )}
      {tab !== 'connect' && !official && officialState.error && (
        <div className="space-y-2">
          <StatusNote tone="danger" text={`تعذّرت قراءة حالة ربط واتساب. ${officialState.error}`} />
          <button type="button" className={changeBtn} onClick={() => setAgain((n) => n + 1)}>
            حاول مرة أخرى
          </button>
        </div>
      )}
      {tab !== 'connect' && !official && !officialState.error && (
        <div className="flex justify-center py-6">
          <DotsSpinner />
        </div>
      )}
      {tab !== 'connect' && !inSetup && official && live !== way && <ConnectFirst text="اختر رقم واتساب لتأكيد الطلبات من تبويب «الربط»، أو اربط رقمًا من «ربط القنوات»." />}
      {tab === 'templates' && live === 'official' && <WATemplatesCards m={waMsgs} set={setWa} section={waSection} />}
      {tab === 'settings' && live && live === way && (
        <>
          <SettingsSteps first="messages">
            <ConfirmationMessagesCard
              c={c}
              was={was.confirmation}
              set={set}
              storeName={storeName}
              connected={live === 'official' || connected}
              official={live === 'official'}
              section={section('messages', ['whatsappEnabled', 'autoSend'])}
            />
            <ConfirmationRulesCards c={c} was={was.confirmation} set={set} section={section} official={live === 'official'} />
            {live === 'official' && <ConfirmReminderStep m={waMsgs} was={was.waMessages} set={setWa} section={waSection} ends={waitingEnds} />}
          </SettingsSteps>
          {!inSetup && <MessageLogCard />}
          {live === 'quick' && <HowItWorksCard />}
          {live === 'quick' && <LimitsCard />}
        </>
      )}

      <WhatsAppQrDialog open={qrOpen} onClose={closeQr}>
        <Bullets ordered items={['افتح واتساب على الهاتف الذي عليه الرقم.', 'اضغط «الأجهزة المرتبطة» ثم «ربط جهاز».', 'وجّه الكاميرا إلى الكود.']} />
      </WhatsAppQrDialog>
      <ConfirmDialog
        open={confirmUnlink}
        destructive
        title="فصل رقم واتساب"
        description={<>تتوقف رسائل التأكيد والتذكير من هذا الرقم حتى تربط رقمًا من جديد.</>}
        confirmLabel="فصل الرقم"
        doneMessage={false}
        onConfirm={() => {
          setConfirmUnlink(false);
          void unlinkWhatsApp().then((error) => (error ? reportFailure(error) : notify.success('تم فصل رقم واتساب')));
        }}
        onCancel={() => setConfirmUnlink(false)}
      />
      <ConfirmDialog
        open={confirmChange}
        destructive
        title="فصل وتغيير طريقة التأكيد"
        description={<>تتوقف رسائل التأكيد حتى تختار طريقة وتربطها من جديد.</>}
        confirmLabel="فصل الطريقة"
        doneMessage={false}
        onConfirm={() => {
          setConfirmChange(false);
          const stop = live === 'official' ? setOfficialConfirm(null) : unlinkWhatsApp();
          void stop.then((error) => {
            if (error) return reportFailure(error);
            notify.success('تم فصل طريقة التأكيد');
            setAgain((n) => n + 1);
            navigate('/confirmation');
          });
        }}
        onCancel={() => setConfirmChange(false)}
      />
    </div>
  );
};
