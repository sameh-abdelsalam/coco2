import { SidebarTrigger } from "@/components/ui/sidebar"

/**
 * Top of the sidebar: platform name centered, with the sidebar open/close button at its end.
 * When the sidebar is collapsed only the button stays, so it can be opened again.
 */
export function PlatformBrand() {
  return (
    <div className="relative flex w-full items-center justify-center">
      <span className="text-lg font-extrabold group-data-[collapsible=icon]:hidden">
        <span className="text-[#E60000]">كوكو</span> <span className="text-[#1E2022]">أوردرز</span>
      </span>
      <SidebarTrigger className="absolute left-0 text-[#1E2022] hover:text-black hover:bg-[#FFF0F0] rounded-icon group-data-[collapsible=icon]:static" />
    </div>
  )
}
