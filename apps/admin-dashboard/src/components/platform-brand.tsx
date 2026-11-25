import { SidebarTrigger } from "@/components/ui/sidebar"

/**
 * Top of the sidebar: platform name centered, with the sidebar open/close button at its end.
 * When the sidebar is collapsed only the button stays, so it can be opened again.
 */
export function PlatformBrand() {
  return (
    <div className="relative flex w-full items-center justify-center font-['flat-jooza']">
      <span data-tatweel="3" className="text-lg font-extrabold group-data-[collapsible=icon]:hidden">
        <span className="text-[#00A844]">كوكو</span> <span className="text-[#17212F]">أوردرز</span>
      </span>
      <SidebarTrigger className="absolute left-0 text-[#17212F] hover:text-black hover:bg-[#E5F5EB] rounded-icon group-data-[collapsible=icon]:static" />
    </div>
  )
}
