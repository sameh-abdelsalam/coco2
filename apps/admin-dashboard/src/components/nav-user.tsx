import { LogOut, UserRound } from "lucide-react"

import { SidebarMenu, SidebarMenuItem } from "@/components/ui/sidebar"
import { formatTwoPartName } from "@/lib/names"

/**
 * Signed-in user at the bottom of the sidebar: avatar icon, two-part name and a logout button.
 * The name is not marked data-no-tatweel on purpose, so Arabic names get the automatic tatweel.
 */
export function NavUser({ user, onLogout }: { user: { name: string }; onLogout?: () => void }) {
  const name = formatTwoPartName(user.name)

  return (
    <SidebarMenu className="font-['flat-jooza']">
      <SidebarMenuItem className="flex items-center gap-2 rounded-container border border-[#C5CED9] bg-white px-2 py-1.5 shadow-md group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:shadow-none group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E5F5EB] text-[#007E33]">
          <UserRound className="size-4" />
        </span>
        <span className="min-w-0 flex-1 truncate text-right text-xs font-bold text-[#17212F] group-data-[collapsible=icon]:hidden" title={user.name}>
          {name}
        </span>
        {/* Only with real accounts (API); sample data has nobody to sign out. */}
        {onLogout && (
          <button
            type="button"
            onClick={onLogout}
            title="تسجيل الخروج"
            aria-label="تسجيل الخروج"
            className="motion-micro motion-press flex h-8 w-8 shrink-0 items-center justify-center rounded-icon text-[#68778A] hover:bg-rose-50 hover:text-rose-600 group-data-[collapsible=icon]:hidden"
          >
            <LogOut className="size-4" />
          </button>
        )}
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
