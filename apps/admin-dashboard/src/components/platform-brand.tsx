import { SidebarTrigger } from '@/components/ui/sidebar';

/**
 * Top of the sidebar: platform name centered, with the sidebar open/close button at its end.
 * When the sidebar is collapsed only the button stays, so it can be opened again.
 */
export function PlatformBrand() {
  return (
    <div className="relative flex w-full items-center justify-center">
      <span dir="ltr" className="text-lg font-extrabold group-data-[collapsible=icon]:hidden">
        <span className="text-[#0F9D58]">CoCo</span> <span className="text-[#333333]">Orders</span>
      </span>
      <SidebarTrigger className="absolute left-0 text-[#333333] hover:text-black hover:bg-[#EAF7F0] rounded-icon group-data-[collapsible=icon]:static" />
    </div>
  );
}
