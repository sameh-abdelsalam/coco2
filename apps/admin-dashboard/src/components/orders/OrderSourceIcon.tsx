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
  tiktok: { Icon: SiTiktok, iconColor: 'text-[#000000]' },
  google: { Icon: SiGoogle, iconColor: 'text-[#EA4335]' },
  whatsapp: { Icon: SiWhatsapp, iconColor: 'text-[#25D366]' },
  snapchat: { Icon: SiSnapchat, iconColor: 'text-[#FFFC00]' },
  direct: { Icon: Store, iconColor: 'text-[#0F9D58]' },
};

/**
 * The brand icon of the channel an order came from, on its own with no tile behind it, and a black
 * outline around every icon (owner, 2026-11-28). The label is the tooltip.
 */
export function OrderSourceIcon({ source, label }: { source: string; label: string }) {
  const { Icon, iconColor } = SOURCE_STYLES[source] ?? SOURCE_STYLES.direct;
  const outlined = Icon !== Store;
  return (
    <span title={label} className="inline-flex items-center justify-center mx-auto cursor-default">
      <Icon
        className={`w-5 h-5 ${outlined ? iconColor : 'text-[#000000]'}`}
        // Filled brand icons get a black stroke drawn under the fill; the store icon is a line icon,
        // so it is drawn in black.
        style={outlined ? { stroke: '#000000', strokeWidth: 1.2, paintOrder: 'stroke' } : undefined}
      />
    </span>
  );
}
