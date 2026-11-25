import { useState } from 'react';
import { ArrowRight, Bell, Search } from 'lucide-react';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { Separator } from '@/components/ui/separator';
import type { PageMeta } from '@/lib/page-metadata';

/**
 * Global sticky header: back button (sub-pages only), sidebar toggle, page title and description
 * on the right; global search and notifications on the left. The search does not search yet.
 */
export function AppHeader({ meta, onBack }: { meta: PageMeta; onBack: (pageId: string) => void }) {
  const [searchTerm, setSearchTerm] = useState('');
  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[#C5CED9] bg-white px-3 sm:px-4">
      <div className="flex items-center gap-3 min-w-0">
        {meta.backTo && (
          <button
            type="button"
            onClick={() => onBack(meta.backTo!)}
            aria-label="العودة"
            title="العودة"
            className="motion-micro motion-press w-9 h-9 shrink-0 rounded-icon border border-[#C5CED9] bg-white hover:bg-[#F1F4F7] text-[#17212F] flex items-center justify-center cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
        {/* On mobile the sidebar is a hidden sheet, so the header keeps a button to open it. */}
        <SidebarTrigger className="md:hidden -mr-1 text-[#17212F] hover:text-black hover:bg-[#E5F5EB] rounded-control" />
        <Separator orientation="vertical" className="md:hidden h-6 bg-[#C5CED9]" />
        <div className="flex flex-col justify-center text-right">
          <h1 className="text-sm sm:text-base font-bold text-[#17212F] leading-tight font-['flat-jooza']">{meta.title}</h1>
          <p className="text-[11px] text-[#526174] leading-tight truncate max-w-[220px] lg:max-w-md hidden md:block mt-0.5">{meta.description}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <div className="relative w-44 sm:w-64 lg:w-80">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#68778A]" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="ابحث عن طلب أو عميل أو منتج"
            aria-label="البحث العام"
            className="motion-micro w-full h-9 pr-9 pl-3 rounded-container bg-white border border-[#C5CED9] text-xs text-[#17212F] placeholder:text-[#68778A] focus:border-[#00A844] focus:ring-1 focus:ring-[#00A844] focus:outline-none"
          />
        </div>
        <button
          aria-label="التنبيهات"
          className="p-2 text-[#17212F] hover:text-black bg-white hover:bg-[#F1F4F7] rounded-icon transition border border-[#C5CED9] shadow-2xs cursor-pointer"
        >
          <Bell className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}
