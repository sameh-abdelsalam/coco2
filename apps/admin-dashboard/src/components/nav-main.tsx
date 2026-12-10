import { useNavigate } from 'react-router-dom';
import { usePendingCounts } from '@/hooks/use-pending-counts';
import { noticePage, useNotices } from '@/lib/notices';
import { preloadPage } from '@/components/layout/page-files';
import type { LucideIcon } from 'lucide-react';

import { SidebarGroup, SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';

export type NavItem = {
  id: string;
  title: string;
  url: string;
  icon: LucideIcon;
  /** Other pages shown as tabs inside this item's page (products holds categories). */
  also?: string[];
};

export type NavSection = {
  label: string;
  items: NavItem[];
};

export function NavMain({ sections, activeId, onSelect }: { sections: NavSection[]; activeId: string; onSelect: (id: string) => void }) {
  const pendingCounts = usePendingCounts();
  const notices = useNotices('');
  const navigate = useNavigate();
  return (
    <>
      {sections.map((section) => (
        <SidebarGroup key={section.label} className="py-1">
          <SidebarGroupLabel className="text-[10px] font-bold text-[#555555] uppercase tracking-wider px-2">{section.label}</SidebarGroupLabel>
          <SidebarMenu className="space-y-0.5">
            {section.items.map((item) => {
              // A sub-page (orders/new, ads/links) or a page shown as its tab (categories) lights its menu item.
              const isActive = [item.id, ...(item.also ?? [])].some((id) => id === activeId || activeId.startsWith(id + '/'));
              const counter = pendingCounts[item.id];
              // What waits for the merchant plus the page's unread notifications (owner, 2026-12-10).
              const waiting = counter?.count ?? 0;
              const unseen = notices.byPage[noticePage(item.url)] ?? 0;
              const pending = waiting + unseen;
              return (
                <SidebarMenuItem key={item.id}>
                  <SidebarMenuButton
                    asChild
                    isActive={isActive}
                    className="group/item relative text-xs text-[#333333] hover:text-[#0B5E3B] hover:bg-[#EAF7F0] rounded-control transition-none data-[active=true]:bg-[#EAF7F0] data-[active=true]:text-[#0B5E3B]"
                  >
                    <a
                      href={item.url}
                      aria-label={item.title}
                      onClick={(e) => {
                        e.preventDefault();
                        onSelect(item.id);
                      }}
                      // The page's file is fetched while the pointer rests on its item, before the click.
                      onPointerEnter={() => preloadPage(item.id)}
                      onFocus={() => preloadPage(item.id)}
                    >
                      <item.icon className="w-4 h-4 text-[#0F9D58] group-hover/item:text-[#0B5E3B] group-data-[active=true]/item:text-[#0B5E3B] shrink-0" />
                      <span className="group-data-[collapsible=icon]:hidden">{item.title}</span>
                      {pending > 0 && (
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            // The counter opens what waits for the merchant (orders: the "تحتاج تدخّلك" tab with the reason
                            // under each order). No hover window (owner, 2026-11-28).
                            e.preventDefault();
                            e.stopPropagation();
                            navigate(waiting ? (counter?.to ?? item.url) : `${item.url}?notices=1`);
                          }}
                          aria-label={`${pending} تحتاج انتباهك`}
                          className="mr-auto min-w-5 h-5 px-1.5 rounded-badge bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:top-0 group-data-[collapsible=icon]:left-0 group-data-[collapsible=icon]:min-w-4 group-data-[collapsible=icon]:h-4 group-data-[collapsible=icon]:px-1"
                        >
                          {pending > 99 ? '99+' : pending}
                        </span>
                      )}
                    </a>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>
      ))}
    </>
  );
}
