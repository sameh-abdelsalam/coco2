import type { ReactNode } from 'react';
import { ExternalLink, type LucideIcon } from 'lucide-react';
import { cn } from 'cn';

// The pieces every platform admin table shares (owner, 2026-12-14): a closed row is one line with no
// cut text and no dots; what is long shows when the row opens.

/** A closed row and its header stay on one line from 1280px; narrower screens wrap, so no column is lost. */
export const ONE_LINE_ROW = 'xl:whitespace-nowrap';

/** A store's name in a closed row: its first two words (the whole name is in the row's details). */
export const shortStoreName = (name: string) => name.trim().split(/\s+/).slice(0, 2).join(' ');

/** The store's own address. */
export const storeUrl = (slug: string) => `https://${slug}.${window.location.host.replace(/^dashboard\./, '')}/`;

/** Opens an address in a new tab; its name shows on hover. */
export function OpenLink({ href, label, children }: { href: string; label: string; children?: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" title={label} aria-label={label} className="motion-micro inline-flex items-center gap-1 p-1 align-middle text-[var(--c-brand)]">
      {children}
      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
    </a>
  );
}

const ACTION_TONES = {
  brand: 'border-[var(--c-brand)]/40 bg-[var(--c-brand-soft)] text-[var(--c-brand)]',
  plain: 'border-[var(--c-line-strong)] bg-[var(--c-surface)] text-[var(--c-text)]',
  danger: 'border-rose-300 bg-[var(--c-surface)] text-rose-700',
};

/** A row action as an icon, like every table; its name shows on hover and the action always confirms. */
/** An action button; `wide` writes its name beside the icon (the actions panel under a row). */
export function RowAction({
  icon: Icon,
  label,
  store,
  tone,
  onClick,
  wide,
}: {
  icon: LucideIcon;
  label: string;
  store: string;
  tone: keyof typeof ACTION_TONES;
  onClick: () => void;
  wide?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={`${label}: ${store}`}
      className={cn('motion-micro inline-flex items-center gap-1.5 p-1.5 rounded-icon border cursor-pointer shrink-0', wide && 'px-3 py-2 text-xs', ACTION_TONES[tone])}
    >
      <Icon className="w-3.5 h-3.5" />
      {wide && label}
    </button>
  );
}
