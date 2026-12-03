import { cn } from '@/lib/utils';

/**
 * The platform name, written out (owner, 2026-12-04: the logo image is gone). Always the English
 * `CoCo Orders`, never the Arabic spelling: "CoCo" in the brand green, "Orders" in black, in
 * Liberation Sans Bold. It is the one mark used everywhere the platform shows its name.
 *
 * The face comes from the `.brand-wordmark` rule in index.css, which has to carry `!important`
 * to beat the app-wide font rule, so this mark keeps its own face while every other word on the
 * page stays Thmanyah Sans. Liberation Sans is not bundled yet: where it is not installed the
 * browser falls back to Arial, which has the same metrics and looks the same.
 *
 * `size` is the font size in pixels.
 */
export function BrandLogo({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <span aria-label="CoCo Orders" className={cn('brand-wordmark shrink-0 select-none whitespace-nowrap leading-none', className)} style={{ fontWeight: 700, fontSize: size }}>
      <span style={{ color: '#1DB954' }}>CoCo</span>
      <span style={{ color: '#000000' }}> Orders</span>
    </span>
  );
}
