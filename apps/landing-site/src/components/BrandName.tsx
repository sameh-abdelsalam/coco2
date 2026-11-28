// The platform name «كوكو أوردرز», styled like the header logo and the dashboard sidebar: «كوكو» in
// brand green and «أوردرز» in dark text (white on dark backgrounds). Use it wherever the name appears.
import { Fragment, type ReactNode } from "react";

export const BRAND = "كوكو أوردرز";

export function BrandName({ light = false }: { light?: boolean }) {
  return (
    <span className="whitespace-nowrap">
      <span className="text-[#0F9D58]">كوكو</span>{" "}
      <span className={light ? "text-white" : "text-[#333333]"}>أوردرز</span>
    </span>
  );
}

// Text with every «كوكو أوردرز» in it shown as BrandName.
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
