import { Layers } from 'lucide-react';
import type { PageMeta } from '@/lib/page-metadata';

/** Placeholder card for a menu entry whose screen is not built yet. */
export function NotBuiltPage({ meta, onNavigate }: { meta: PageMeta; onNavigate: (pageId: string) => void }) {
  return (
    <div className="bg-white rounded-surface p-8 border border-[#D4D4D4] shadow-xs text-center space-y-4">
      <div className="w-16 h-16 rounded-icon bg-[#F2F2F2] text-[#000000] flex items-center justify-center mx-auto">
        <Layers className="w-8 h-8" />
      </div>
      <h2 className="text-xl font-bold text-[#000000]">{meta.title}</h2>
      <p className="text-sm text-[#000000] max-w-md mx-auto">{meta.description}</p>
      <div className="pt-4 flex justify-center gap-3">
        <button
          onClick={() => onNavigate('orders')}
          className="bg-[#1DB954] hover:bg-[#1ED760] text-[#000000] text-xs font-bold px-5 py-2.5 rounded-control transition cursor-pointer"
        >
          الانتقال إلى إدارة الطلبات
        </button>
        <button
          onClick={() => onNavigate('home')}
          className="bg-[#F2F2F2] hover:bg-[#F2F2F2] text-[#000000] text-xs font-bold px-5 py-2.5 rounded-control transition cursor-pointer"
        >
          العودة للرئيسية
        </button>
      </div>
    </div>
  );
}
