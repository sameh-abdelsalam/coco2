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
  if (!parts.length) return <span className="text-[var(--c-muted)]">-</span>;
  const [main, ...subs] = parts;
  return (
    <span className="inline-flex flex-wrap items-center justify-center gap-1">
      <span className="px-2 py-0.5 rounded-badge bg-[var(--c-brand-soft)] text-[var(--c-brand)] text-[11px] font-bold">{main}</span>
      {subs.map((s, i) => (
        <span key={`${s}-${i}`} className="inline-flex items-center gap-1">
          <ChevronLeft className="w-3 h-3 text-[var(--c-muted)]" aria-hidden="true" />
          <span className="px-2 py-0.5 rounded-badge bg-[var(--c-surface)] border border-[var(--c-line)] text-[var(--c-text)] text-[11px] font-bold">{s}</span>
        </span>
      ))}
    </span>
  );
}
