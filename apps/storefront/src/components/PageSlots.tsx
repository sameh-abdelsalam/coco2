// Add-on sections of the product and category pages (owner 2026-12-08): the page keeps its built-in
// look; a design adds sections at fixed places (GET /storefront/sections) and restyles the page's
// data-koko-block hooks with its CSS. The platform actions work inside them as on the home page.

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { koko } from '../koko/client';
import { withPreview } from '../koko/preview';
import { useThemeActions } from '../koko/theme-actions';

type Part = { id: string; html: string };
const Parts = createContext<Part[]>([]);

/** Loads the page's sections and wires their actions; Slot places one of them. */
export const PageSlots: React.FC<{
  page: 'product' | 'category';
  refId: string;
  onSelectProduct: (id: string) => void;
  onOpenCart: () => void;
  children: React.ReactNode;
}> = ({ page, refId, onSelectProduct, onOpenCart, children }) => {
  const [parts, setParts] = useState<Part[]>([]);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    koko.get<{ sections: Part[] }>(withPreview(`/sections?page=${page}&ref=${encodeURIComponent(refId)}`)).then(
      (r) => alive && setParts(r.sections),
      () => alive && setParts([]),
    );
    return () => {
      alive = false;
    };
  }, [page, refId]);

  useThemeActions(ref, parts, { onSelectProduct, onOpenCart });

  return (
    <div ref={ref} className="contents">
      <Parts.Provider value={parts}>{children}</Parts.Provider>
    </div>
  );
};

export const Slot: React.FC<{ id: string }> = ({ id }) => (
  <>
    {useContext(Parts)
      .filter((p) => p.id === id)
      .map((p) => (
        <section key={p.id} data-koko-section={p.id} dangerouslySetInnerHTML={{ __html: p.html }} />
      ))}
  </>
);
