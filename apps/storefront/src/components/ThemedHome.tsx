// The home page from the store's theme (plan phase T): the server renders the theme's Liquid
// sections with the store's live data (GET /storefront/home); this component only places that HTML
// and runs the platform actions a template marks with data-koko-* (templates carry no scripts).
// Without a theme the store keeps its built-in home (children).

import React, { useEffect, useRef, useState } from 'react';
import { koko } from '../koko/client';
import { addToCart } from '../services/cartService';
import { useToast } from '../context/ToastContext';
import { withPreview } from '../koko/preview';

interface Home {
  themed: boolean;
  sections: { id: string; html: string }[];
  style?: string;
  preview?: 'draft' | 'expired';
}

export const ThemedHome: React.FC<{
  children: React.ReactNode;
  onSelectProduct: (id: string) => void;
  onOpenCart: () => void;
}> = ({ children, onSelectProduct, onOpenCart }) => {
  const [home, setHome] = useState<Home | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const { showToast } = useToast();

  useEffect(() => {
    let alive = true;
    koko.get<Home>(withPreview('/home')).then(
      (h) => alive && setHome(h),
      () => alive && setHome({ themed: false, sections: [] }),
    );
    return () => {
      alive = false;
    };
  }, []);

  // One listener for every platform action inside the theme's HTML.
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const onClick = async (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-koko-add-to-cart],[data-koko-buy-now],[data-koko-quick-view]');
      if (!el) return;
      e.preventDefault();
      const quick = el.getAttribute('data-koko-quick-view');
      if (quick) return onSelectProduct(quick);
      const id = el.getAttribute('data-koko-add-to-cart') || el.getAttribute('data-koko-buy-now') || '';
      const variant = el.getAttribute('data-koko-variant') || '';
      if (!variant) return onSelectProduct(id);
      // Same answers as the built-in cards' cart button (useQuickAdd): a refused or failed add is said.
      try {
        const problem = await addToCart(id, variant, 1);
        if (problem) showToast(problem, 'warning');
        else if (el.hasAttribute('data-koko-buy-now')) onOpenCart();
        else showToast('تم إضافة المنتج للسلة بنجاح', 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'تعذر إضافة المنتج للسلة', 'error');
      }
    };
    root.addEventListener('click', onClick);
    return () => root.removeEventListener('click', onClick);
  }, [home, onSelectProduct, onOpenCart, showToast]);

  if (!home) return null;
  if (!home.themed || home.sections.length === 0) return <>{children}</>;
  return (
    <div ref={ref} className="koko-theme">
      {home.sections.map((s) => (
        <section key={s.id} data-koko-section={s.id} dangerouslySetInnerHTML={{ __html: s.html }} />
      ))}
    </div>
  );
};
