import { useNavigate } from 'react-router-dom';
import { usePendingCounts } from '@/hooks/use-pending-counts';
import { noticePage, useNotices } from '@/lib/notices';
import { preloadPage } from '@/components/layout/page-files';
import type { LucideIcon } from 'lucide-react';

import { SidebarGroup, SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from '@/components/ui/sidebar';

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
  // On a phone the menu covers the page, so choosing from it closes it at once (owner, 2026-12-25).
  const { setOpenMobile } = useSidebar();
  return (
    <>
      {sections.map((section) => (
        <SidebarGroup key={section.label} className="py-1">
          <SidebarGroupLabel className="text-[10px] font-bold text-[var(--c-text-2)] uppercase tracking-wider px-2">{section.label}</SidebarGroupLabel>
          <SidebarMenu className="space-y-0.5">
            {section.items.map((item) => {
              // A sub-page (orders/new, ads/links) or a page shown as its tab (categories) lights its menu item.
              const pages = [item.id, ...(item.also ?? [])];
              const isActive = pages.some((id) => id === activeId || activeId.startsWith(id + '/'));
              // What waits for the merchant plus the page's unread notifications (owner, 2026-12-10).
              const waiting = pages.reduce((n, id) => n + (pendingCounts[id]?.count ?? 0), 0);
              const unseen = pages.reduce((n, id) => n + (notices.byPage[noticePage(`/${id === 'home' ? '' : id}`)] ?? 0), 0);
              const pending = waiting + unseen;
              return (
                <SidebarMenuItem key={item.id} className="relative">
                  <SidebarMenuButton
                    asChild
                    isActive={isActive}
                    className="group/item relative max-md:h-11 text-xs max-md:text-sm text-[var(--c-text)] hover:text-[var(--c-brand)] hover:bg-[var(--c-brand-soft)] rounded-control transition-none data-[active=true]:bg-[var(--c-brand-soft)] data-[active=true]:text-[var(--c-brand)]"
                  >
                    <a
                      className={pending > 0 ? 'pl-8' : undefined}
                      href={item.url}
                      aria-label={item.title}
                      onClick={(e) => {
                        // Ctrl/Cmd/middle click opens the page in a new tab, as any link does.
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                        e.preventDefault();
                        setOpenMobile(false);
                        onSelect(item.id);
                      }}
                      // The page's file is fetched while the pointer rests on its item, before the click.
                      onPointerEnter={() => preloadPage(item.id)}
                      onFocus={() => preloadPage(item.id)}
                    >
                      <item.icon className="w-4 h-4 text-[var(--c-brand)] group-hover/item:text-[var(--c-brand)] group-data-[active=true]/item:text-[var(--c-brand)] shrink-0" />
                      <span className="group-data-[collapsible=icon]:hidden">{item.title}</span>
                    </a>
                  </SidebarMenuButton>
                  {pending > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        // The counter opens what waits for the merchant (orders: the «يحتاج إجراء» tab, each problem
                        // open under its order), or the notifications page. No hover window (owner, 2026-11-28).
                        setOpenMobile(false);
                        const first = pages.find((id) => pendingCounts[id]?.count);
                        navigate(first ? (pendingCounts[first].to ?? item.url) : '/notifications');
                      }}
                      aria-label={`${item.title}: ${pending} تحتاج انتباهك`}
                      className="motion-micro absolute left-2 top-1/2 -translate-y-1/2 min-w-5 h-5 max-md:min-w-7 max-md:h-7 px-1.5 rounded-badge bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center cursor-pointer group-data-[collapsible=icon]:top-0 group-data-[collapsible=icon]:left-0 group-data-[collapsible=icon]:translate-y-0 group-data-[collapsible=icon]:min-w-4 group-data-[collapsible=icon]:h-4 group-data-[collapsible=icon]:px-1"
                    >
                      {pending > 99 ? '99+' : pending}
                    </button>
                  )}
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>
      ))}
    </>
  );
}
