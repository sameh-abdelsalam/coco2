import { Store } from 'lucide-react';
import { GoogleIcon, MetaIcon, SnapchatIcon, TikTokIcon, WhatsAppIcon } from '@/components/common/BrandIcons';

/** The official logo of each order source; unknown sources fall back to the store icon in brand green. */
const SOURCE_ICONS: Record<string, (p: { className?: string }) => React.JSX.Element> = {
  meta: MetaIcon,
  tiktok: TikTokIcon,
  google: GoogleIcon,
  whatsapp: WhatsAppIcon,
  snapchat: SnapchatIcon,
};

/**
 * The brand icon of the channel an order came from, on its own with no tile behind it (owner,
 * 2026-11-28). The label is the tooltip.
 */
export function OrderSourceIcon({ source, label }: { source: string; label: string }) {
  const Icon = SOURCE_ICONS[source];
  return (
    <span title={label} className="inline-flex items-center justify-center mx-auto cursor-default">
      {Icon ? <Icon className="w-5 h-5" /> : <Store className="w-5 h-5 text-[var(--c-brand)]" />}
    </span>
  );
}
