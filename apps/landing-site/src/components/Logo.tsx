// Site logo (owner, 2026-12-04): the Arabic wordmark «كوكو أوردرز» in the font's الحروف المرسلة (ss01),
// «كوكو» in brand green, «أوردرز» dark (white on dark backgrounds). The intro site only; the name in
// text stays «CoCo Orders» (BrandName).
export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="whitespace-nowrap text-2xl font-medium leading-none [font-feature-settings:'ss01']">
      <span className="text-[#0F9D58]">كوكو</span> <span className={light ? 'text-white' : 'text-[#333333]'}>أوردرز</span>
    </span>
  );
}
