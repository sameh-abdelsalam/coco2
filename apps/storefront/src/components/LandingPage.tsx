// A landing page (<store>/<slug>, owner 2026-12-08): the server renders its Liquid template with
// the store's live data (GET /storefront/pages/{slug}); this page places that HTML, its CSS, the
// platform actions and the order forms. The draft shows only through its secret preview link. An
// expired preview link shows the published page with no banner.

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eye } from 'lucide-react';
import { coco, CocoError } from '../coco/client';
import { withPagePreview } from '../coco/preview';
import { readProduct } from '../coco/product-reads';
import { useStoreVersion } from '../coco/store-data';
import { useThemeActions } from '../coco/theme-actions';
import { applyLandingSeo } from '../coco/seo';
import { LandingOrderForm, formLabels } from './LandingOrderForm';
import { NotFoundPage } from './NotFoundPage';

interface Page {
  slug: string;
  title: string;
  description: string;
  productId: string;
  html: string;
  style: string;
  preview?: 'draft' | 'expired';
}

interface Props {
  slug: string;
  onGoHome: () => void;
  onSelectProduct: (id: string) => void;
  onOpenCart: () => void;
  onOrderCompleted: (orderNumber: string) => void;
}

export const LandingPage: React.FC<Props> = ({ slug, onGoHome, onSelectProduct, onOpenCart, onOrderCompleted }) => {
  const [page, setPage] = useState<Page | null | 'missing' | 'error'>(null);
  const [attempt, setAttempt] = useState(0);
  const [forms, setForms] = useState<HTMLElement[]>([]);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    const read = async () => {
      const p = await coco.get<Page>(withPagePreview(`/pages/${encodeURIComponent(slug)}`));
      await readProduct(p.productId).catch(() => false); // named in the page's search data
      return p;
    };
    read().then(
      (p) => alive && setPage(p),
      // Only a real 404 is «not found»: a network blip on the customer's phone offers a retry
      // instead of telling them the merchant's page does not exist.
      (err) => alive && setPage(err instanceof CocoError && err.status === 404 ? 'missing' : 'error'),
    );
    return () => {
      alive = false;
    };
  }, [slug, attempt]);

  // The merchant's change: read again, except a page with an order form (its typed details would go;
  // the form itself shows new prices).
  const version = useStoreVersion();
  const still = forms.length > 0;
  useEffect(() => {
    if (!version || still) return;
    let alive = true;
    coco.get<Page>(withPagePreview(`/pages/${encodeURIComponent(slug)}`)).then(
      (p) => alive && setPage((old) => (old && typeof old === 'object' && old.html === p.html && old.style === p.style ? old : p)),
      () => undefined, // the page on the screen stays
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  useEffect(() => {
    if (!page || typeof page !== 'object') return;
    applyLandingSeo(page.title, page.description, page.productId, !!page.preview);
    const el = document.createElement('style');
    el.setAttribute('data-coco-page-style', '');
    el.textContent = page.style; // checked on the server: loads nothing from outside, no scripts
    document.head.appendChild(el);
    setForms(Array.from(ref.current?.querySelectorAll<HTMLElement>('[data-coco-order-form]') || []));
    return () => el.remove();
  }, [page]);

  useThemeActions(ref, page, { onSelectProduct, onOpenCart });

  if (page === null)
    return (
      <div dir="rtl" role="status" className="min-h-[50vh] flex items-center justify-center text-sm text-neutral-400">
        جاري تحميل الصفحة...
      </div>
    );
  if (page === 'missing') return <NotFoundPage onGoHome={onGoHome} />;
  if (page === 'error')
    return (
      <div dir="rtl" className="min-h-[50vh] flex flex-col items-center justify-center gap-4 text-center px-4">
        <p className="text-sm text-neutral-300">تعذر تحميل الصفحة، تحقق من الإنترنت وحاول مرة أخرى.</p>
        <button
          type="button"
          onClick={() => {
            setPage(null);
            setAttempt((a) => a + 1);
          }}
          className="px-6 py-2.5 rounded-xl bg-[#d8f946] text-black font-bold text-sm cursor-pointer"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  return (
    <>
      <div ref={ref} className="coco-page" data-coco-landing={page.slug} dangerouslySetInnerHTML={{ __html: page.html }} />
      {forms.map((node, i) =>
        createPortal(
          <LandingOrderForm productId={node.getAttribute('data-coco-order-form') || page.productId} onOrderCompleted={onOrderCompleted} {...formLabels(node)} />,
          node,
          String(i),
        ),
      )}
      {page.preview === 'draft' && (
        <div
          dir="rtl"
          data-coco-part="preview-banner"
          className="fixed bottom-0 inset-x-0 z-[100] flex items-center justify-center gap-2 bg-[#0F9D58] px-4 py-2 text-sm text-white"
        >
          <Eye className="size-4" />
          معاينة صفحة غير منشورة. لا يراها العملاء حتى تُنشر من لوحة التحكم.
        </div>
      )}
    </>
  );
};
