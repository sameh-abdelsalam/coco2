import type { Feature } from "../content";

// The icon of a feature: WhatsApp keeps its brand green, every other icon takes the given color.
export function FeatureIcon({ feature, className }: { feature: Feature; className: string }) {
  const Icon = feature.icon;
  return <Icon className={feature.whatsapp ? `${className} !text-[#25D366]` : className} />;
}
