import { Layers } from 'lucide-react';
import type { PageMeta } from '@/lib/page-metadata';

/** Placeholder card for a menu entry whose screen is not built yet. */
export function NotBuiltPage({ meta, onNavigate }: { meta: PageMeta; onNavigate: (pageId: string) => void }) {
  return (
    <div className="bg-white rounded-surface p-8 border border-slate-200 shadow-xs text-center space-y-4">
      <div className="w-16 h-16 rounded-icon bg-[#EBF7EE] text-[#00A844] flex items-center justify-center mx-auto">
        <Layers className="w-8 h-8" />
      </div>
      <h2 className="text-xl font-bold text-slate-900 font-['flat-jooza']">{meta.title}</h2>
      <p className="text-sm text-slate-600 max-w-md mx-auto">{meta.description}</p>
      <div className="pt-4 flex justify-center gap-3">
        <button
          onClick={() => onNavigate('orders')}
          className="bg-[#00A844] hover:bg-[#008F3A] text-white text-xs font-bold px-5 py-2.5 rounded-control transition cursor-pointer"
        >
          الانتقال إلى إدارة الطلبات
        </button>
        <button
          onClick={() => onNavigate('home')}
          className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-5 py-2.5 rounded-control transition cursor-pointer"
        >
          العودة للرئيسية
        </button>
      </div>
    </div>
  );
}
