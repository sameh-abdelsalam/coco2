// The home page from the store's theme (plan phase T): the server renders the theme's Liquid
// sections with the store's live data (GET /storefront/home); this component only places that HTML
// and runs the platform actions a template marks with data-koko-* (templates carry no scripts).
// Without a theme the store keeps its built-in home (children).

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { koko } from '../koko/client';
import { withPreview } from '../koko/preview';
import { useThemeActions } from '../koko/theme-actions';

interface Home {
  themed: boolean;
  replace?: boolean;
  sections: { id: string; html: string }[];
  style?: string;
  preview?: 'draft' | 'expired';
}

type Part = { id: string; html: string };
const Slots = createContext<Part[]>([]);

const part = (s: Part) => <section key={s.id} data-koko-section={s.id} dangerouslySetInnerHTML={{ __html: s.html }} />;

/** Where a design adds its own section between the built-in home blocks. */
export const HomeSlot: React.FC<{ id: string }> = ({ id }) => (
  <>
    {useContext(Slots)
      .filter((s) => s.id === id)
      .map(part)}
  </>
);

export const ThemedHome: React.FC<{
  children: React.ReactNode;
  onSelectProduct: (id: string) => void;
  onOpenCart: () => void;
}> = ({ children, onSelectProduct, onOpenCart }) => {
  const [home, setHome] = useState<Home | null>(null);
  const ref = useRef<HTMLDivElement>(null);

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

  useThemeActions(ref, home, { onSelectProduct, onOpenCart });

  if (!home) return null;
  if (!home.themed || home.sections.length === 0) return <>{children}</>;
  if (home.replace)
    return (
      <div ref={ref} className="koko-theme">
        {home.sections.map(part)}
      </div>
    );
  // Add-ons only: the built-in home stays whole, with the additions above and below it.
  return (
    <div ref={ref} className="koko-theme">
      {home.sections.filter((s) => s.id === 'top_template').map(part)}
      <Slots.Provider value={home.sections}>{children}</Slots.Provider>
      {home.sections.filter((s) => s.id === 'bottom_template').map(part)}
    </div>
  );
};
