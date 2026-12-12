import { Layers } from 'lucide-react';
import type { PageMeta } from '@/lib/page-metadata';

/** Placeholder card for a menu entry whose screen is not built yet. */
export function NotBuiltPage({ meta, onNavigate }: { meta: PageMeta; onNavigate: (pageId: string) => void }) {
  return (
    <div className="bg-white rounded-surface p-8 border border-[#C8C8C8] shadow-xs text-center space-y-4">
      <div className="w-16 h-16 rounded-icon bg-[#EAF7F0] text-[#0F9D58] flex items-center justify-center mx-auto">
        <Layers className="w-8 h-8" />
      </div>
      <h2 className="text-xl font-bold text-[#333333]">{meta.title}</h2>
      <p className="text-sm text-[#555555] max-w-md mx-auto">{meta.description}</p>
      <div className="pt-4 flex justify-center gap-3">
        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="motion-micro motion-press bg-[#0F9D58] hover:bg-[#0B5E3B] text-white text-xs font-bold px-5 py-2.5 rounded-control cursor-pointer"
        >
          الانتقال إلى إدارة الطلبات
        </button>
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="motion-micro motion-press bg-white hover:bg-[#EAF7F0] border border-[#A8A8A8] text-[#333333] text-xs font-bold px-5 py-2.5 rounded-control cursor-pointer"
        >
          العودة للرئيسية
        </button>
      </div>
    </div>
  );
}
