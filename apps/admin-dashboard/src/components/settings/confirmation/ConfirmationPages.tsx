import { SettingsSteps } from '@/components/common/SettingsSteps';
import { ReviewSettings } from '@/components/suspect-orders/ReviewSettings';
import { useWhatsApp, whatsappReady } from '@/lib/api/whatsapp-api';
import { useWhatsAppNeed } from '@/lib/needs';
import { ConfirmationMessagesStep } from './ConfirmationMessagesCard';
import { CallsStep, NoReplyStep } from './ConfirmationRulesCards';
import { ConfirmReminderStep } from './WAMessagesCards';

/** Settings > رسائل التأكيد والتذكير: nothing here works before the store's number is linked. */
export function ConfirmationMessagesPage() {
  const official = !whatsappReady(useWhatsApp());
  return (
    <SettingsSteps need={useWhatsAppNeed('إرسال رسائل التأكيد والتذكير')}>
      <ConfirmationMessagesStep official={official} />
      {official && <ConfirmReminderStep />}
      <NoReplyStep official={official} />
    </SettingsSteps>
  );
}

/** Settings > المكالمات والطلبات المشكوك فيها. */
export function CallsPage() {
  return (
    <>
      <SettingsSteps>
        <CallsStep />
      </SettingsSteps>
      <ReviewSettings />
    </>
  );
}
