import { SiInstagram, SiMessenger, SiWhatsapp } from 'react-icons/si';
import { cn } from 'cn';
import type { ChannelKind } from '@/lib/api/inbox-api';

export const CHANNEL_LABEL: Record<ChannelKind, string> = { whatsapp: 'واتساب', messenger: 'ماسنجر', instagram: 'إنستجرام' };

/** Each channel's official mark in its own color (WhatsApp always #25D366). */
export const ChannelIcon = ({ kind, className }: { kind: ChannelKind; className?: string }) => {
  const cls = cn('w-4 h-4 shrink-0', className);
  if (kind === 'whatsapp') return <SiWhatsapp className={cn(cls, 'text-[#25D366]')} aria-label={CHANNEL_LABEL.whatsapp} />;
  if (kind === 'messenger') return <SiMessenger className={cn(cls, 'text-[#0866FF]')} aria-label={CHANNEL_LABEL.messenger} />;
  return <SiInstagram className={cn(cls, 'text-[#E1306C]')} aria-label={CHANNEL_LABEL.instagram} />;
};
