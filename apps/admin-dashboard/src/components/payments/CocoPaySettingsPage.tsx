import React from 'react';
import { TriangleAlert } from 'lucide-react';
import { useCollection } from '@/lib/collection';
import { integrationsStore } from '@/lib/integrations-store';
import { usePayGateway } from '@/lib/api/pay-gateway-api';
import { TRANSFER_IDS, isTransferId, phoneWarnings, showsMethods, transferApps } from '@/lib/coco-pay';
import { CocoPayDevicesCard } from '@/components/payments/CocoPayDevicesCard';
import { CocoPayIntro, CocoPayStartCard, PhonesLoading, UninstallCocoPay } from '@/components/payments/CocoPayStart';
import { PayPageCard } from '@/components/payments/PayPageCard';
import { TransferLateCard } from '@/components/payments/TransferLateCard';
import { SettingsSteps } from '@/components/common/SettingsSteps';

/** What stops CoCo Pay confirming transfers, shown while it is on (nothing until the phones are read). */
export const CocoPayWarnings: React.FC = () => {
  const [apps] = useCollection(integrationsStore);
  const { loaded, devices } = usePayGateway();
  const on = apps.some((a) => isTransferId(a.id) && a.installed && a.enabled);
  const warnings = loaded && on ? phoneWarnings(devices) : [];
  if (warnings.length === 0) return null;
  return (
    <div role="alert" className="motion-enter rounded-surface border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
      {warnings.map((w) => (
        <p key={w} className="flex items-start gap-1.5">
          <TriangleAlert className="w-4 h-4 shrink-0 text-amber-600" />
          {w}
        </p>
      ))}
    </div>
  );
};

/** CoCo Pay's page: how to install it, then linking a phone and nothing else, then what is left to run it, the phones, a late transfer on either method, and the payment page's countdown. Each method's own settings are on its own page. */
export const CocoPaySettingsPage: React.FC = () => {
  const [apps] = useCollection(integrationsStore);
  const { loaded, devices } = usePayGateway();
  const channels = transferApps(apps);

  if (channels.length === 0) return <CocoPayIntro />;
  if (!loaded) return <PhonesLoading />;

  const linked = showsMethods(channels, devices);
  return (
    <div className="space-y-3 pb-8">
      <CocoPayWarnings />
      {/* An install cut half-way: one channel is still missing. */}
      {channels.length < TRANSFER_IDS.length && <CocoPayIntro />}
      <CocoPayStartCard channels={channels} />
      {devices.length > 0 && <CocoPayDevicesCard />}
      {linked && (
        <SettingsSteps first="late" team>
          <TransferLateCard />
          <PayPageCard />
        </SettingsSteps>
      )}
      <UninstallCocoPay />
    </div>
  );
};
