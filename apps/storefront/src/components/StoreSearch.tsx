import React, { useState } from 'react';
import { Search } from 'lucide-react';
import { appPath } from '../coco/paths';
import { ALL_PRODUCTS } from '../services/categoryService';

/**
 * Search every product of the store (owner's review G-12: the phone menu had no search). Opens the
 * all-products page with the words in ?q=; the page's own filters and sorting still apply.
 */
export const StoreSearch: React.FC<{ onDone?: () => void; className?: string }> = ({ onDone, className = '' }) => {
  const [q, setQ] = useState('');
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const words = q.trim();
    if (!words) return;
    window.history.pushState(null, '', appPath(`/category/${ALL_PRODUCTS}?q=${encodeURIComponent(words)}`));
    window.dispatchEvent(new PopStateEvent('popstate'));
    onDone?.();
  };
  return (
    <form role="search" onSubmit={submit} className={`relative ${className}`}>
      <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400 pointer-events-none" />
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="ابحث عن منتج"
        aria-label="ابحث عن منتج"
        className="w-full h-10 pr-10 pl-4 rounded-full bg-white/[0.06] border border-white/15 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-[#d8f946]/60"
      />
    </form>
  );
};
