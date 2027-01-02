import { SettingsSteps } from '@/components/common/SettingsSteps';
import { ConversionSignalsCard, StoreEventsCard } from '@/components/settings/tracking/ConversionSignalsCard';
import { PurchaseMomentCard, ServerSendingStep } from '@/components/settings/tracking/PurchaseMomentCard';
import { isConnected, PLATFORMS, type Tracking } from '@/components/settings/tracking/tracking-config';
import { useSettingsDraft } from '@/lib/settings-draft';

/** Settings > إرسال الأحداث: what is sent to the ad platforms and when; nothing is sent before one is linked. */
export function EventsSettings() {
  const { saved, draft, setDraft, partOf } = useSettingsDraft();
  const t = draft.tracking;
  const set = (p: Partial<Tracking>) => setDraft((d) => ({ ...d, tracking: { ...d.tracking, ...p } }));
  const section = partOf('tracking');
  const need = PLATFORMS.some((p) => isConnected(saved.tracking[p.key]))
    ? undefined
    : { text: 'يجب ربط منصة إعلانات واحدة على الأقل أولًا للتمكن من إرسال الأحداث إليها.', to: '/settings/platforms', label: 'ربط منصة' };
  const step = { t, was: saved.tracking, set };
  return (
    <SettingsSteps need={need}>
      <ServerSendingStep {...step} section={section('sending', ['serverSide'])} />
      <PurchaseMomentCard {...step} section={section('moment', ['purchaseAt'])} />
      <ConversionSignalsCard {...step} section={section('signals', ['confirmedOrders', 'onlinePaidOrders', 'deliveredOrders'])} />
      <StoreEventsCard {...step} section={section('events', ['events'])} />
    </SettingsSteps>
  );
}
