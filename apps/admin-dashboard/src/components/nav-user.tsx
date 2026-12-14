import { useRef } from 'react';
import { LogOut, UserRound } from 'lucide-react';

import { SidebarMenu, SidebarMenuItem } from '@/components/ui/sidebar';
import { formatTwoPartName } from '@/lib/names';

/**
 * Signed-in user at the bottom of the sidebar: avatar icon, two-part name and a logout button.
 */
export function NavUser({ user, onLogout }: { user: { name: string }; onLogout?: () => void }) {
  const name = formatTwoPartName(user.name);
  const leaving = useRef(false);

  return (
    <SidebarMenu className="">
      <SidebarMenuItem className="flex items-center gap-2 rounded-container border border-[var(--c-line)] bg-[var(--c-surface)] px-2 py-1.5 shadow-xs group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:shadow-none group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-icon bg-[var(--c-brand-soft)] text-[var(--c-brand)] group-data-[collapsible=icon]:hidden">
          <UserRound className="size-4" />
        </span>
        <span className="min-w-0 flex-1 truncate text-right text-xs font-bold text-[var(--c-text)] group-data-[collapsible=icon]:hidden" title={user.name}>
          {name}
        </span>
        {onLogout && (
          <button
            type="button"
            onClick={() => {
              if (leaving.current) return;
              leaving.current = true;
              onLogout();
            }}
            title="تسجيل الخروج"
            aria-label="تسجيل الخروج"
            className="motion-micro motion-press flex h-8 w-8 shrink-0 items-center justify-center rounded-icon text-[var(--c-muted)] hover:bg-rose-50 hover:text-rose-600"
          >
            <LogOut className="size-4" />
          </button>
        )}
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
