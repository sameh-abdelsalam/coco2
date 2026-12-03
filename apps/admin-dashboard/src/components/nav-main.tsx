import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePendingCounts } from '@/hooks/use-pending-counts';
import { preloadPage } from '@/components/layout/page-files';
import type { LucideIcon } from 'lucide-react';

import { SidebarGroup, SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';

export type NavItem = {
  id: string;
  title: string;
  url: string;
  icon: LucideIcon;
};

export type NavSection = {
  label: string;
  items: NavItem[];
};

export function NavMain({ sections, activeId, onSelect }: { sections: NavSection[]; activeId: string; onSelect: (id: string) => void }) {
  const pendingCounts = usePendingCounts();
  const navigate = useNavigate();
  // The pressed item shows as selected at once, while its page is still opening (the page change is
  // a transition), so it never falls back to the hover color in between and flickers.
  const [pressed, setPressed] = useState<string | null>(null);
  useEffect(() => setPressed(null), [activeId]);
  const selectedId = pressed ?? activeId;

  // One black marker slides down (or up) from the old item to the new one (owner, 2026-12-04).
  // It moves with transform only; its size follows the item it sits on.
  const menuRef = useRef<HTMLDivElement>(null);
  const [marker, setMarker] = useState({ y: 0, x: 0, w: 0, h: 0, shown: false, moved: false });
  useLayoutEffect(() => {
    const place = () => {
      const box = menuRef.current;
      const link = box?.querySelector<HTMLElement>(`[data-nav-id="${selectedId}"]`);
      if (!box || !link) return setMarker((m) => ({ ...m, shown: false }));
      const r = link.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      setMarker((m) => ({ y: r.top - b.top, x: r.left - b.left, w: r.width, h: r.height, shown: true, moved: m.shown }));
    };
    place();
    const ro = new ResizeObserver(place);
    if (menuRef.current) ro.observe(menuRef.current);
    return () => ro.disconnect();
  }, [selectedId, sections]);

  return (
    <div ref={menuRef} className="relative">
      <div
        aria-hidden
        className="nav-marker pointer-events-none absolute top-0 left-0 rounded-control bg-[#1DB954]"
        data-moved={marker.moved}
        style={{ width: marker.w, height: marker.h, transform: `translate3d(${marker.x}px, ${marker.y}px, 0)`, opacity: marker.shown ? 1 : 0 }}
      />
      {sections.map((section) => (
        <SidebarGroup key={section.label} className="py-1">
          <SidebarGroupLabel className="text-[10px] font-bold text-[#000000] uppercase tracking-wider px-2">{section.label}</SidebarGroupLabel>
          <SidebarMenu className="space-y-0.5">
            {section.items.map((item) => {
              const isActive = item.id === selectedId;
              const counter = pendingCounts[item.id];
              const pending = counter?.count ?? 0;
              return (
                <SidebarMenuItem key={item.id}>
                  <SidebarMenuButton
                    asChild
                    isActive={isActive}
                    className="group/item relative text-xs text-[#000000] hover:text-[#000000] hover:bg-[#F2F2F2] rounded-control relative z-10 motion-micro active:text-white data-[active=true]:bg-transparent data-[active=true]:text-white data-[active=true]:hover:bg-transparent data-[active=true]:hover:text-white"
                  >
                    <a
                      href={item.url}
                      data-nav-id={item.id}
                      aria-label={item.title}
                      onClick={(e) => {
                        e.preventDefault();
                        setPressed(item.id);
                        onSelect(item.id);
                      }}
                      // The page's file is fetched while the pointer rests on its item, before the click.
                      onPointerEnter={() => preloadPage(item.id)}
                      onFocus={() => preloadPage(item.id)}
                    >
                      <item.icon className="w-4 h-4 text-[#000000] group-hover/item:text-[#000000] group-active/item:text-white group-data-[active=true]/item:text-white group-data-[active=true]/item:group-hover/item:text-white shrink-0" />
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
                            navigate(counter?.to ?? item.url);
                          }}
                          aria-label={`${pending} تحتاج تدخّلك`}
                          className="mr-auto min-w-5 h-5 px-1.5 rounded-badge bg-[#000000] text-white text-[10px] font-bold flex items-center justify-center group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:top-0 group-data-[collapsible=icon]:left-0 group-data-[collapsible=icon]:min-w-4 group-data-[collapsible=icon]:h-4 group-data-[collapsible=icon]:px-1"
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
    </div>
  );
}
