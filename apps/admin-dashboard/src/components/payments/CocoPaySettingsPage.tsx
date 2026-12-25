import React from 'react';
import { useNavigate } from 'react-router-dom';
import { TriangleAlert } from 'lucide-react';
import { useCollection } from '@/lib/collection';
import { integrationsStore } from '@/lib/integrations-store';
import { usePayGateway } from '@/lib/api/pay-gateway-api';
import { TRANSFER_IDS, isTransferId, phoneReady, phoneWarnings } from '@/lib/coco-pay';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { RecordNotFound } from '@/components/common/form';
import { CocoPayDevicesCard } from '@/components/payments/CocoPayDevicesCard';
import { TransferChannelCard } from '@/components/payments/TransferChannelCard';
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

/** CoCo Pay settings: the steps of each transfer channel, the late-transfer rules, then the phones that confirm transfers. */
export const CocoPaySettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const [apps] = useCollection(integrationsStore);
  const { loaded, devices } = usePayGateway();
  const channels = TRANSFER_IDS.map((id) => apps.find((a) => a.id === id)).filter((a) => a?.installed) as typeof apps;

  if (channels.length === 0) return <RecordNotFound message="ثبّت CoCo Pay أولًا لتضبط إعداداته." backLabel="العودة إلى طرق الدفع" onBack={() => navigate('/payments')} />;

  return (
    <div className="space-y-3 pb-8">
      <CocoPayWarnings />
      {/* The phones are read first: a channel may be on only with a phone ready (no read, no guess). */}
      {loaded ? (
        <SettingsSteps first={`${channels[0].id}-accounts`} team>
          {channels.map((app) => (
            <TransferChannelCard key={app.id} app={app} canTurnOn={phoneReady(devices)} />
          ))}
          <TransferLateCard />
        </SettingsSteps>
      ) : (
        <div className="flex justify-center py-6">
          <DotsSpinner />
        </div>
      )}
      <CocoPayDevicesCard />
    </div>
  );
};
