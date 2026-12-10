import type { CSSProperties } from 'react';
import { Icon, type IconifyIcon } from '@iconify/react';
import whatsapp from '@iconify-icons/logos/whatsapp-icon';
import meta from '@iconify-icons/logos/meta-icon';
import facebook from '@iconify-icons/logos/facebook';
import instagram from '@iconify-icons/logos/instagram-icon';
import messenger from '@iconify-icons/logos/messenger';
import tiktok from '@iconify-icons/logos/tiktok-icon';
import google from '@iconify-icons/logos/google-icon';
import { SiSnapchat } from 'react-icons/si';

type BrandProps = { className?: string; style?: CSSProperties };

/** One brand logo in its own official colors, bundled (no network): the Iconify «logos» set. */
const brand = (data: IconifyIcon, name: string) => {
  const C = ({ className, style }: BrandProps) => <Icon icon={data} className={className} style={style} aria-hidden />;
  C.displayName = name;
  return C;
};

/**
 * The brand icons of the whole dashboard (owner, 2026-12-10: official full-color logos). The
 * «logos» set has no Snapchat: its ghost stays the Simple Icons one in Snapchat yellow, outlined
 * in black so it shows on white.
 */
export const WhatsAppIcon = brand(whatsapp, 'WhatsAppIcon');
export const MetaIcon = brand(meta, 'MetaIcon');
export const FacebookIcon = brand(facebook, 'FacebookIcon');
export const InstagramIcon = brand(instagram, 'InstagramIcon');
export const MessengerIcon = brand(messenger, 'MessengerIcon');
export const TikTokIcon = brand(tiktok, 'TikTokIcon');
export const GoogleIcon = brand(google, 'GoogleIcon');
export const SnapchatIcon = ({ className, style }: BrandProps) => (
  <SiSnapchat className={className} style={{ color: '#FFFC00', stroke: '#000000', strokeWidth: 1.2, paintOrder: 'stroke', ...style }} aria-hidden />
);

export type BrandIcon = (props: BrandProps) => React.JSX.Element;

/** A brand logo as a card's icon (Card `iconNode`): the same square as the green job icons, in white so the logo keeps its colors. */
export const BrandTile = ({ icon: I }: { icon: BrandIcon }) => (
  <span className="w-8 h-8 shrink-0 rounded-icon bg-white border border-[#C8C8C8] flex items-center justify-center">
    <I className="w-5 h-5" />
  </span>
);
