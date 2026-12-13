import { SidebarTrigger } from '@/components/ui/sidebar';
import { BrandLogo } from '@/components/common/BrandLogo';

/**
 * Top of the sidebar: platform name centered, with the sidebar open/close button at its end.
 * When the sidebar is collapsed only the button stays, so it can be opened again.
 */
export function PlatformBrand() {
  return (
    <div className="relative flex w-full items-center justify-center">
      <BrandLogo className="text-lg group-data-[collapsible=icon]:hidden" />
      <SidebarTrigger className="absolute left-0 text-[var(--c-text)] hover:text-[var(--c-brand)] hover:bg-[var(--c-brand-soft)] rounded-icon group-data-[collapsible=icon]:static" />
    </div>
  );
}
