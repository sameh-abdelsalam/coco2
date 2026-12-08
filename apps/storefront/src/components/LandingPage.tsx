// A landing page (<store>/p/<slug>, owner 2026-12-08): the server renders its Liquid template with
// the store's live data (GET /storefront/pages/{slug}); this page places that HTML, its CSS, the
// platform actions and the order forms. The draft shows only through its secret preview link.

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eye } from 'lucide-react';
import { koko } from '../koko/client';
import { withPagePreview } from '../koko/preview';
import { useThemeActions } from '../koko/theme-actions';
import { applyLandingSeo } from '../koko/seo';
import { LandingOrderForm } from './LandingOrderForm';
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
  const [page, setPage] = useState<Page | null | 'missing'>(null);
  const [forms, setForms] = useState<HTMLElement[]>([]);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    koko.get<Page>(withPagePreview(`/pages/${encodeURIComponent(slug)}`)).then(
      (p) => alive && setPage(p),
      () => alive && setPage('missing'),
    );
    return () => {
      alive = false;
    };
  }, [slug]);

  useEffect(() => {
    if (!page || page === 'missing') return;
    applyLandingSeo(page.title, page.description, page.productId, !!page.preview);
    const el = document.createElement('style');
    el.setAttribute('data-koko-page-style', '');
    el.textContent = page.style; // checked on the server: loads nothing from outside, no scripts
    document.head.appendChild(el);
    setForms(Array.from(ref.current?.querySelectorAll<HTMLElement>('[data-koko-order-form]') || []));
    return () => el.remove();
  }, [page]);

  useThemeActions(ref, page, { onSelectProduct, onOpenCart });

  if (page === null) return null;
  if (page === 'missing') return <NotFoundPage onGoHome={onGoHome} />;
  return (
    <>
      <div ref={ref} className="koko-page" data-koko-landing={page.slug} dangerouslySetInnerHTML={{ __html: page.html }} />
      {forms.map((node, i) => createPortal(<LandingOrderForm productId={node.getAttribute('data-koko-order-form') || ''} onOrderCompleted={onOrderCompleted} />, node, String(i)))}
      {page.preview && (
        <div
          dir="rtl"
          data-koko-part="preview-banner"
          className="fixed bottom-0 inset-x-0 z-[100] flex items-center justify-center gap-2 bg-[#0F9D58] px-4 py-2 text-sm text-white"
        >
          <Eye className="size-4" />
          {page.preview === 'draft' ? 'معاينة صفحة غير منشورة. لا يراها العملاء حتى تُنشر من لوحة التحكم.' : 'انتهى رابط المعاينة. اطلب رابطًا جديدًا من لوحة التحكم.'}
        </div>
      )}
    </>
  );
};
