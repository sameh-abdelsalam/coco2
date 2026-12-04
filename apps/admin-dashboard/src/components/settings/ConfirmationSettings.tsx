import React, { useCallback, useEffect, useState } from 'react';
import { CONFIRMATION_NEEDS_MERCHANT } from '@/lib/order-flow/confirmation';
import { useOrdersMatching } from '@/components/orders/use-orders-matching';
import { ConfirmDialog } from '@/components/data-table';
import { refreshWhatsApp, unlinkWhatsApp, useWhatsApp, whatsappReady } from '@/lib/api/whatsapp-api';
import { reportFailure } from '@/lib/api/records';
import { notify } from '@/lib/notify';
import type { StoreSettings } from '@/lib/settings-store';
import { WhatsAppQrDialog } from './whatsapp/WhatsAppQrDialog';
import { Bullets } from './confirmation/confirmation-parts';
import { LinkNumberCard } from './confirmation/LinkNumberCard';
import { ConfirmationMessagesCard } from './confirmation/ConfirmationMessagesCard';
import { MessageLogCard } from './confirmation/MessageLogCard';
import { HowItWorksCard, LimitsCard } from './confirmation/HowItWorksCards';
import { ConfirmationRulesCards } from './confirmation/ConfirmationRulesCards';
import type { SectionOf } from '@/lib/section-save';

type Confirmation = StoreSettings['confirmation'];

/** Order confirmation over WhatsApp: link the number, sending rules, how it works, and limits. */
export const ConfirmationSettings: React.FC<{
  c: Confirmation;
  set: (p: Partial<Confirmation>) => void;
  storeName: string;
  /** Asks the settings page for the save row of one container here. */
  section: SectionOf<Confirmation>;
}> = ({ c, set, storeName, section }) => {
  // New orders, read from the server (the dashboard holds only the orders it has read).
  const newOrders = useOrdersMatching('deliveryStatus=new');
  const [qrOpen, setQrOpen] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const wa = useWhatsApp();
  const connected = whatsappReady(wa);
  const closeQr = useCallback(() => setQrOpen(false), []);

  // The number's status is read when the page opens and again after the QR window closes.
  useEffect(() => {
    if (!qrOpen) void refreshWhatsApp();
  }, [qrOpen]);

  // Orders waiting for a manual confirmation
  const waiting = newOrders.filter((o) => o.deliveryStatus === 'new' && CONFIRMATION_NEEDS_MERCHANT.includes(o.confirmation?.state ?? 'manual'));

  return (
    <div className="space-y-3">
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
      <ConfirmationMessagesCard
        c={c}
        set={set}
        storeName={storeName}
        connected={connected}
        section={section('messages', ['whatsappEnabled', 'autoSend', 'message', 'replyConfirmed', 'replyChange', 'replyCancelled'])}
      />
      <MessageLogCard />
      <HowItWorksCard />
      <ConfirmationRulesCards c={c} set={set} section={section} />
      <LimitsCard />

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
    </div>
  );
};
