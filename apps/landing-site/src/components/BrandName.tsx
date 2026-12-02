// The platform name «CoCo Orders», styled like the header logo and the dashboard sidebar: «CoCo» in
// brand green and «Orders» in dark text (white on dark backgrounds). Use it wherever the name appears.
import { Fragment, type ReactNode } from "react";

export const BRAND = "CoCo Orders";

export function BrandName({ light = false }: { light?: boolean }) {
  return (
    <span dir="ltr" className="whitespace-nowrap">
      <span className="text-[#0F9D58]">CoCo</span>{" "}
      <span className={light ? "text-white" : "text-[#333333]"}>Orders</span>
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
