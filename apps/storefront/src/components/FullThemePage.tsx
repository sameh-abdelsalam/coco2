// A page of the store's full theme (owner, 2026-12-09): the server renders the whole page, layout,
// header and footer included, with the store's live data (GET /storefront/page). This places that
// HTML and its CSS, runs the platform actions, and mounts the platform blocks the theme placed: the
// cart, the checkout, order tracking and the order form. Links inside the theme stay in the store.
// When the store has no working full theme (themed false) onBuiltIn shows the built-in design.

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eye } from 'lucide-react';
import { coco } from '../coco/client';
import { withPreview } from '../coco/preview';
import { useStoreVersion } from '../coco/store-data';
import { appPath } from '../coco/paths';
import { useThemeActions } from '../coco/theme-actions';
import { CartPage } from './cart/CartPage';
import { OrderPage } from './order/OrderPage';
import { LandingOrderForm, formLabels } from './LandingOrderForm';

export type ThemePage = 'home' | 'product' | 'category' | 'products' | 'search' | 'cart' | 'checkout' | 'track' | 'not_found';

interface Result {
  themed: boolean;
  html?: string;
  style?: string;
  preview?: 'draft' | 'expired';
  problem?: string;
}

interface Props {
  page: ThemePage;
  refId?: string;
  query?: string;
  orderNumber?: string;
  onBuiltIn: () => void;
  navigateTo: (path: string) => void;
  onSelectProduct: (id: string) => void;
  onOpenCart: () => void;
  onOrderCompleted: (orderNumber: string) => void;
}

const BLOCKS = '[data-coco-cart],[data-coco-checkout],[data-coco-track],[data-coco-order-form]';

export const FullThemePage: React.FC<Props> = (p) => {
  const [res, setRes] = useState<Result | null>(null);
  const [blocks, setBlocks] = useState<HTMLElement[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  const { page, refId = '', query = '', onBuiltIn, navigateTo } = p;

  useEffect(() => {
    let alive = true;
    const qs = new URLSearchParams({ name: page, ref: refId, q: query }).toString();
    coco.get<Result>(withPreview(`/page?${qs}`)).then(
      (r) => {
        if (!alive) return;
        if (!r.themed && !r.problem) onBuiltIn();
        else setRes(r);
      },
      () => alive && onBuiltIn(),
    );
    return () => {
      alive = false;
    };
  }, [page, refId, query, onBuiltIn]);

  // The merchant's change: the server draws the page again. A page holding a cart, checkout, order or
  // order form keeps its place (they show new prices by themselves), or the typed details would go.
  const version = useStoreVersion();
  const still = blocks.length > 0;
  useEffect(() => {
    if (!version || still) return;
    let alive = true;
    const qs = new URLSearchParams({ name: page, ref: refId, q: query }).toString();
    coco.get<Result>(withPreview(`/page?${qs}`)).then(
      (r) => alive && r.themed && setRes((old) => (old?.html === r.html && old?.style === r.style ? old : r)),
      () => undefined, // the page on the screen stays
    );
    return () => {
      alive = false;
    };
    // Only a new version of the store's data; the page's own change is read above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  useEffect(() => {
    if (!res?.themed) return;
    const el = document.createElement('style');
    el.setAttribute('data-coco-theme-style', '');
    el.textContent = res.style || ''; // checked on the server: loads nothing from outside, no scripts
    document.head.appendChild(el);
    setBlocks(Array.from(ref.current?.querySelectorAll<HTMLElement>(BLOCKS) || []));
    return () => el.remove();
  }, [res]);

  // A link to a store address opens inside the app; outside links and new tabs behave as links.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
      if (!a || a.target === '_blank' || a.hasAttribute('download') || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      // A same-page anchor keeps the browser's own jump; only store addresses open in the app.
      if (url.pathname === window.location.pathname && url.search === window.location.search && url.hash) return;
      const base = appPath('/').replace(/\/$/, '');
      const inside = !base || url.pathname === base || url.pathname.startsWith(`${base}/`);
      if (!inside) return; // another store or a platform page: a real navigation
      e.preventDefault();
      navigateTo((base ? url.pathname.slice(base.length) : url.pathname) + url.search + url.hash || '/');
    };
    el.addEventListener('click', onClick);
    return () => el.removeEventListener('click', onClick);
  }, [res, navigateTo]);

  useThemeActions(ref, res, { onSelectProduct: p.onSelectProduct, onOpenCart: p.onOpenCart, onNavigate: navigateTo });

  if (!res) return null;
  if (!res.themed)
    return (
      <div dir="rtl" data-coco-part="preview-problem" className="p-6 text-sm">
        تعذّر عرض هذه الصفحة في المسودة: {res.problem}
      </div>
    );
  const block = (node: HTMLElement) => {
    if (node.hasAttribute('data-coco-cart'))
      return <CartPage onOrderCompleted={p.onOrderCompleted} onContinueShopping={() => navigateTo('/products')} onSelectProduct={p.onSelectProduct} />;
    if (node.hasAttribute('data-coco-checkout'))
      return <CartPage initialStep={2} onOrderCompleted={p.onOrderCompleted} onContinueShopping={() => navigateTo('/products')} onSelectProduct={p.onSelectProduct} />;
    if (node.hasAttribute('data-coco-track'))
      return <OrderPage orderNumber={p.orderNumber || ''} onNavigateHome={() => navigateTo('/')} onNavigateProducts={() => navigateTo('/products')} />;
    return <LandingOrderForm productId={node.getAttribute('data-coco-order-form') || ''} onOrderCompleted={p.onOrderCompleted} {...formLabels(node)} />;
  };
  return (
    <>
      <div ref={ref} dir="rtl" className="coco-theme" data-coco-theme-page={page} dangerouslySetInnerHTML={{ __html: res.html || '' }} />
      {blocks.map((node, i) => (
        <React.Fragment key={i}>
          {createPortal(
            <div
              data-coco-part={node
                .getAttributeNames()
                .find((n) => n.startsWith('data-coco-'))
                ?.slice(10)}
            >
              {block(node)}
            </div>,
            node,
          )}
        </React.Fragment>
      ))}
      {res.preview === 'draft' && (
        <div
          dir="rtl"
          data-coco-part="preview-banner"
          className="fixed bottom-0 inset-x-0 z-[100] flex items-center justify-center gap-2 bg-[#0F9D58] px-4 py-2 text-sm text-white"
        >
          <Eye className="size-4" />
          معاينة تصميم غير منشور. لا يراه العملاء حتى يُنشر.
        </div>
      )}
    </>
  );
};
