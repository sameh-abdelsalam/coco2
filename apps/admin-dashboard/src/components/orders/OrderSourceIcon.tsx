import { Store } from 'lucide-react';
import { SiGoogle, SiMeta, SiSnapchat, SiTiktok, SiWhatsapp } from 'react-icons/si';
import type { IconType } from 'react-icons';

interface SourceStyle {
  Icon: IconType | typeof Store;
  iconColor: string;
}

/** Brand icon color of each order source; unknown sources fall back to the store icon. */
const SOURCE_STYLES: Record<string, SourceStyle> = {
  meta: { Icon: SiMeta, iconColor: 'text-[#0081FB]' },
  tiktok: { Icon: SiTiktok, iconColor: 'text-[#252943]' },
  google: { Icon: SiGoogle, iconColor: 'text-[#EA4335]' },
  whatsapp: { Icon: SiWhatsapp, iconColor: 'text-[#25D366]' },
  snapchat: { Icon: SiSnapchat, iconColor: 'text-[#FFFC00]' },
  direct: { Icon: Store, iconColor: 'text-[#252943]' },
};

/**
 * The brand icon of the channel an order came from, on its own with no tile behind it (owner,
 * 2026-11-28). Only the yellow Snapchat ghost gets a black outline, so it shows on white. The label is
 * the tooltip.
 */
export function OrderSourceIcon({ source, label }: { source: string; label: string }) {
  const { Icon, iconColor } = SOURCE_STYLES[source] ?? SOURCE_STYLES.direct;
  const outlined = source === 'snapchat';
  return (
    <span title={label} className="inline-flex items-center justify-center mx-auto cursor-default">
      <Icon
        className={`w-5 h-5 ${iconColor}`}
        // The black stroke is drawn under the yellow fill.
        style={outlined ? { stroke: '#252943', strokeWidth: 1.2, paintOrder: 'stroke' } : undefined}
      />
    </span>
  );
}
