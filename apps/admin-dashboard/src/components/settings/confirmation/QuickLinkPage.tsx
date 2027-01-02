import { useCallback, useEffect, useState } from 'react';
import { CONFIRMATION_NEEDS_MERCHANT } from '@/lib/order-flow/confirmation';
import { ConfirmDialog } from '@/components/data-table';
import { useOrdersMatching } from '@/components/orders/use-orders-matching';
import { refreshWhatsApp, unlinkWhatsApp, useWhatsApp, whatsappReady } from '@/lib/api/whatsapp-api';
import { reportFailure } from '@/lib/api/records';
import { notify } from '@/lib/notify';
import { useSettingsDraft } from '@/lib/settings-draft';
import { WhatsAppQrDialog } from '../whatsapp/WhatsAppQrDialog';
import { Bullets } from './confirmation-parts';
import { HowItWorksCard, LimitsCard } from './HowItWorksCards';
import { LinkNumberCard } from './LinkNumberCard';

/**
 * The quick link by QR code. Parked with CoCo Done (owner, 2026-12-09): no page opens it, and it is
 * kept whole so turning CoCo Done back on needs only a place in the settings.
 */
export function QuickLinkPage() {
  const { draft, setDraft, partOf } = useSettingsDraft();
  const newOrders = useOrdersMatching('deliveryStatus=new');
  const [qrOpen, setQrOpen] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const wa = useWhatsApp();
  const closeQr = useCallback(() => setQrOpen(false), []);
  // The number's status is read when the page opens and again after the QR window closes.
  useEffect(() => {
    if (!qrOpen) void refreshWhatsApp();
  }, [qrOpen]);
  const waiting = newOrders.filter((o) => o.deliveryStatus === 'new' && CONFIRMATION_NEEDS_MERCHANT.includes(o.confirmation?.state ?? 'manual'));
  return (
    <div className="space-y-3">
      <LinkNumberCard
        c={draft.confirmation}
        set={(p) => setDraft((d) => ({ ...d, confirmation: { ...d.confirmation, ...p } }))}
        storeName={draft.store.name}
        wa={wa}
        connected={whatsappReady(wa)}
        waiting={waiting}
        onOpenQr={() => setQrOpen(true)}
        onUnlink={() => setConfirmUnlink(true)}
        section={partOf('confirmation')('number', ['numberAge'])}
      />
      <HowItWorksCard />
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
}
