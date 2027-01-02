import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { AlertTriangle, CheckCircle2, Clock, Info, XCircle } from 'lucide-react';

export type NoteTone = 'waiting' | 'info' | 'danger' | 'success' | 'neutral';

const TONES: Record<NoteTone, { cls: string; Icon: LucideIcon }> = {
  waiting: { cls: 'bg-amber-100 border-amber-200 text-amber-800', Icon: Clock },
  info: { cls: 'bg-sky-100 border-sky-200 text-sky-800', Icon: Info },
  danger: { cls: 'bg-rose-100 border-rose-200 text-rose-800', Icon: XCircle },
  success: { cls: 'bg-[var(--c-brand-soft)] border-[var(--c-line)] text-[var(--c-brand)]', Icon: CheckCircle2 },
  neutral: { cls: 'bg-[var(--c-brand-soft)] border-[var(--c-brand-soft)] text-[var(--c-text)]', Icon: AlertTriangle },
};

/**
 * A status explanation as a badge (owner 2026-12-10, everywhere): as wide as its words, an icon,
 * a clear background and border in the status tone; long text wraps inside it, the icon in its middle.
 */
export function StatusNote({ tone, text, icon }: { tone: NoteTone; text: ReactNode; icon?: LucideIcon }) {
  const t = TONES[tone];
  const Icon = icon ?? t.Icon;
  return (
    <p className={`motion-appear flex w-fit max-w-full items-center gap-2 rounded-container border px-2.5 py-1.5 text-xs text-right ${t.cls}`}>
      <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
      <span className="whitespace-pre-line break-words">{text}</span>
    </p>
  );
}

/** A warning inside a table's row (owner, 2027-01-02): small red words and no badge; the row itself is colored (`alertRowClass`). */
export function RowAlert({ text, title }: { text: ReactNode; title?: string }) {
  return (
    <span title={title} className="block whitespace-pre-line text-[11px] font-medium text-rose-700 [font-feature-settings:'ss01']">
      {text}
    </span>
  );
}

/** A row that holds a warning is red end to end (owner, 2026-12-17, 2027-01-02). */
export const alertRowClass = 'bg-rose-50';
