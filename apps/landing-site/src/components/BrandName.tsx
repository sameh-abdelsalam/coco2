// The platform name «CoCo Orders», styled like the header logo and the dashboard sidebar: «CoCo» in
// green (lime on dark backgrounds) and «Orders» in black (white on dark backgrounds). Use it wherever the name appears.
import { Fragment, type ReactNode } from 'react';

export const BRAND = 'CoCo Orders';

export function BrandName({ light = false }: { light?: boolean }) {
  return (
    <span dir="ltr" className="whitespace-nowrap">
      <span className={light ? 'text-[#BBFF00]' : 'text-[#23D200]'}>CoCo</span> <span className={light ? 'text-white' : 'text-[#000000]'}>Orders</span>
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
