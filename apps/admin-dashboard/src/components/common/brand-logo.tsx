import { cn } from '@/lib/utils';

/**
 * The platform logo (owner, 2026-12-04): the black tile with "CoCo Orders" in lime, the one image
 * used everywhere the platform shows its name. `size` is its width in pixels.
 */
export function BrandLogo({ size = 40, className }: { size?: number; className?: string }) {
  return <img src="/brand/logo.png" alt="CoCo Orders" width={size} height={size} className={cn('shrink-0 select-none', className)} draggable={false} />;
}
