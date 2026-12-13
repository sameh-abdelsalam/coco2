import { Layers } from 'lucide-react';
import type { PageMeta } from '@/lib/page-metadata';

/** Placeholder card for a menu entry whose screen is not built yet. */
export function NotBuiltPage({ meta, onNavigate }: { meta: PageMeta; onNavigate: (pageId: string) => void }) {
  return (
    <div className="bg-[var(--c-surface)] rounded-surface p-8 border border-[var(--c-line)] shadow-xs text-center space-y-4">
      <div className="w-16 h-16 rounded-icon bg-[var(--c-brand-soft)] text-[var(--c-brand)] flex items-center justify-center mx-auto">
        <Layers className="w-8 h-8" />
      </div>
      <h2 className="text-xl font-bold text-[var(--c-text)]">{meta.title}</h2>
      <p className="text-sm text-[var(--c-text-2)] max-w-md mx-auto">{meta.description}</p>
      <div className="pt-4 flex justify-center gap-3">
        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="motion-micro motion-press bg-[var(--c-brand)] hover:bg-[var(--c-brand-hover)] text-[var(--c-on-brand)] text-xs font-bold px-5 py-2.5 rounded-control cursor-pointer"
        >
          الانتقال إلى إدارة الطلبات
        </button>
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="motion-micro motion-press bg-[var(--c-surface)] hover:bg-[var(--c-brand-soft)] border border-[var(--c-line-strong)] text-[var(--c-text)] text-xs font-bold px-5 py-2.5 rounded-control cursor-pointer"
        >
          العودة للرئيسية
        </button>
      </div>
    </div>
  );
}
