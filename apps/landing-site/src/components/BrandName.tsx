// The platform name «CoCo Orders», the same mark as the dashboard sidebar: «CoCo» in the brand
// green and «Orders» in black (white on a dark background), always in Liberation Sans Bold
// through the `.brand-wordmark` rule in index.css, never the app font. Use it wherever the name
// appears.
import { Fragment, type ReactNode } from 'react';

export const BRAND = 'CoCo Orders';

export function BrandName({ light = false }: { light?: boolean }) {
  return (
    <span dir="ltr" className="brand-wordmark whitespace-nowrap font-bold">
      <span className="text-[#1DB954]">CoCo</span> <span className={light ? 'text-white' : 'text-[#000000]'}>Orders</span>
    </span>
  );
}

// Text with every «CoCo Orders» in it shown as BrandName.
export function withBrand(text: string, light = false): ReactNode {
  const parts = text.split(BRAND);
  if (parts.length === 1) return text;
  return parts.map((part, i) => (
    <Fragment key={i}>
      {part}
      {i < parts.length - 1 && <BrandName light={light} />}
    </Fragment>
  ));
}
