import { usePendingCounts } from '@/hooks/use-pending-counts'
import type { LucideIcon } from "lucide-react"

import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"

export type NavItem = {
  id: string
  title: string
  url: string
  icon: LucideIcon
}

export type NavSection = {
  label: string
  items: NavItem[]
}

export function NavMain({
  sections,
  activeId,
  onSelect,
}: {
  sections: NavSection[]
  activeId: string
  onSelect: (id: string) => void
}) {
  const pendingCounts = usePendingCounts()
  return (
    <>
      {sections.map((section) => (
        <SidebarGroup key={section.label} className="font-['flat-jooza'] py-1">
          <SidebarGroupLabel className="text-[10px] font-bold text-[#526174] uppercase tracking-wider font-['flat-jooza'] px-2">
            {section.label}
          </SidebarGroupLabel>
          <SidebarMenu className="space-y-0.5">
            {section.items.map((item) => {
              const isActive = item.id === activeId
              const pending = pendingCounts[item.id] ?? 0
              return (
                <SidebarMenuItem key={item.id}>
                  <SidebarMenuButton
                    asChild
                    isActive={isActive}
                    className="relative text-xs text-[#17212F] hover:text-[#007E33] hover:bg-[#E5F5EB] rounded-control transition font-medium data-[active=true]:bg-[#E5F5EB] data-[active=true]:text-[#007E33] data-[active=true]:font-bold"
                  >
                    <a
                      href={item.url}
                      aria-label={item.title}
                      onClick={(e) => {
                        e.preventDefault()
                        onSelect(item.id)
                      }}
                    >
                      <item.icon className="w-4 h-4 text-[#00A844] shrink-0" />
                      <span className="font-['flat-jooza'] group-data-[collapsible=icon]:hidden">{item.title}</span>
                      {pending > 0 && (
                        <span
                          aria-label={`${pending} بانتظار إجراء`}
                          className="mr-auto min-w-5 h-5 px-1.5 rounded-badge bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:top-0 group-data-[collapsible=icon]:left-0 group-data-[collapsible=icon]:min-w-4 group-data-[collapsible=icon]:h-4 group-data-[collapsible=icon]:px-1"
                        >
                          {pending > 99 ? '99+' : pending}
                        </span>
                      )}
                    </a>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )
            })}
          </SidebarMenu>
        </SidebarGroup>
      ))}
    </>
  )
}
