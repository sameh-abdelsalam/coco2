// The platform logo (owner, 2026-12-07): the text «كوكو أوردرز», «كوكو» in brand green and «أوردرز» dark,
// in Thmanyah Sans with الحروف المرسلة (ss01). The same text logo as the intro site, used everywhere.
export function BrandLogo({ className = '' }: { className?: string }) {
  return (
    <span className={`whitespace-nowrap font-medium [font-feature-settings:'ss01'] ${className}`}>
      <span className="text-[var(--c-brand)]">كوكو</span> <span className="text-[var(--c-text)]">أوردرز</span>
    </span>
  );
}
