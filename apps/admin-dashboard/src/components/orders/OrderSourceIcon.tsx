import { Store } from 'lucide-react';
import { SiGoogle, SiMeta, SiSnapchat, SiTiktok, SiWhatsapp } from 'react-icons/si';
import type { IconType } from 'react-icons';

interface SourceStyle {
  Icon: IconType | typeof Store;
  iconColor: string;
  hover: string;
}

/** Brand icon and hover colors of each order source; unknown sources fall back to the store icon. */
const SOURCE_STYLES: Record<string, SourceStyle> = {
  meta: { Icon: SiMeta, iconColor: 'text-[#0081FB]', hover: 'hover:bg-blue-50 hover:border-blue-400' },
  tiktok: { Icon: SiTiktok, iconColor: 'text-[#000000]', hover: 'hover:bg-slate-100 hover:border-[#333333]' },
  google: { Icon: SiGoogle, iconColor: 'text-[#EA4335]', hover: 'hover:bg-red-50 hover:border-red-400' },
  whatsapp: { Icon: SiWhatsapp, iconColor: 'text-[#25D366]', hover: 'hover:bg-emerald-50 hover:border-[#0F9D58]' },
  snapchat: { Icon: SiSnapchat, iconColor: 'text-[#FFFC00]', hover: 'hover:bg-yellow-50 hover:border-yellow-400' },
  direct: { Icon: Store, iconColor: 'text-[#0F9D58]', hover: 'hover:bg-emerald-50 hover:border-[#0F9D58]' },
};

/** Small tile with the brand icon of the channel an order came from (label shown as a tooltip). */
export function OrderSourceIcon({ source, label }: { source: string; label: string }) {
  const { Icon, iconColor, hover } = SOURCE_STYLES[source] ?? SOURCE_STYLES.direct;
  return (
    <div
      title={label}
      className={`w-7 h-7 rounded-icon bg-[#EAF7F0] border border-[#C8C8C8] ${hover} flex items-center justify-center mx-auto transition cursor-default shadow-2xs`}
    >
      <Icon className={`w-3.5 h-3.5 ${iconColor}`} />
    </div>
  );
}
