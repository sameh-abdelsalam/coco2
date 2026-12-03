import { ChevronLeft } from 'lucide-react';

/**
 * Shows a product variant split into its parts, so it reads clearly as a variant:
 * "بيج / M" becomes a green main pill (بيج) and a white sub pill (M). Use it in every
 * accordion that lists products with variants. Renders "-" when there is no variant.
 */
export function VariantTag({ name }: { name?: string }) {
  const parts = (name ?? '')
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length) return <span className="text-[#000000]">-</span>;
  const [main, ...subs] = parts;
  return (
    <span className="inline-flex flex-wrap items-center justify-center gap-1">
      <span className="px-2 py-0.5 rounded-badge bg-[#F2F2F2] text-[#000000] text-[11px] font-bold">{main}</span>
      {subs.map((s) => (
        <span key={s} className="inline-flex items-center gap-1">
          <ChevronLeft className="w-3 h-3 text-[#000000]" aria-hidden="true" />
          <span className="px-2 py-0.5 rounded-badge bg-white border border-[#D4D4D4] text-[#000000] text-[11px] font-bold">{s}</span>
        </span>
      ))}
    </span>
  );
}
