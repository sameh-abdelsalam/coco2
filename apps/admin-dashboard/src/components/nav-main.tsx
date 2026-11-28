import { useNavigate } from 'react-router-dom'
import { usePendingCounts } from '@/hooks/use-pending-counts'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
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
  const navigate = useNavigate()
  return (
    <>
      {sections.map((section) => (
        <SidebarGroup key={section.label} className="py-1">
          <SidebarGroupLabel className="text-[10px] font-bold text-[#555555] uppercase tracking-wider px-2">
            {section.label}
          </SidebarGroupLabel>
          <SidebarMenu className="space-y-0.5">
            {section.items.map((item) => {
              const isActive = item.id === activeId
              const counter = pendingCounts[item.id]
              const pending = counter?.count ?? 0
              return (
                <SidebarMenuItem key={item.id}>
                  <SidebarMenuButton
                    asChild
                    isActive={isActive}
                    className="group/item relative text-xs text-[#333333] hover:text-[#0B5E3B] hover:bg-[#EAF7F0] rounded-control transition font-medium data-[active=true]:bg-[#EAF7F0] data-[active=true]:text-[#0B5E3B] data-[active=true]:font-bold"
                  >
                    <a
                      href={item.url}
                      aria-label={item.title}
                      onClick={(e) => {
                        e.preventDefault()
                        onSelect(item.id)
                      }}
                    >
                      <item.icon className="w-4 h-4 text-[#0F9D58] group-data-[active=true]/item:text-[#0B5E3B] shrink-0" />
                      <span className="group-data-[collapsible=icon]:hidden">{item.title}</span>
                      {pending > 0 && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            // The counter opens the list of what waits (for orders: the "needs action" tab).
                            e.preventDefault()
                            e.stopPropagation()
                            navigate(counter?.to ?? item.url)
                          }}
                          aria-label={`${pending} بانتظار إجراء: ${counter?.breakdown.join('، ')}`}
                          className="mr-auto min-w-5 h-5 px-1.5 rounded-badge bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:top-0 group-data-[collapsible=icon]:left-0 group-data-[collapsible=icon]:min-w-4 group-data-[collapsible=icon]:h-4 group-data-[collapsible=icon]:px-1"
                        >
                          {pending > 99 ? '99+' : pending}
                        </span>
                          </TooltipTrigger>
                          <TooltipContent side="left" className="text-xs">
                            <span className="block font-bold mb-1">بانتظار إجراء منك</span>
                            {counter?.breakdown.map((b) => (
                              <span key={b} className="block">{b}</span>
                            ))}
                          </TooltipContent>
                        </Tooltip>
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
