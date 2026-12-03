import { BrandLogo } from '@/components/common/brand-logo';
import { SidebarTrigger } from '@/components/ui/sidebar';

/**
 * Top of the sidebar: platform name centered, with the sidebar open/close button at its end.
 * When the sidebar is collapsed only the button stays, so it can be opened again.
 */
export function PlatformBrand() {
  return (
    <div className="relative flex w-full items-center justify-center">
      <BrandLogo size={44} className="group-data-[collapsible=icon]:hidden" />
      <SidebarTrigger className="absolute left-0 text-[#252943] hover:text-black hover:bg-[#F1F2F8] rounded-icon group-data-[collapsible=icon]:static" />
    </div>
  );
}
