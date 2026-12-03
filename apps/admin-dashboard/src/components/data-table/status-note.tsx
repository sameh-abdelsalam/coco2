import type { LucideIcon } from 'lucide-react';
import { AlertTriangle, CheckCircle2, Clock, Info, XCircle } from 'lucide-react';

export type NoteTone = 'waiting' | 'info' | 'danger' | 'success' | 'neutral';

const TONES: Record<NoteTone, { cls: string; Icon: LucideIcon }> = {
  waiting: { cls: 'bg-[#F1F2F8] text-[#252943]', Icon: Clock },
  info: { cls: 'bg-[#F1F2F8] text-[#252943]', Icon: Info },
  danger: { cls: 'bg-[#F1F2F8] text-[#252943]', Icon: XCircle },
  success: { cls: 'bg-[#F1F2F8] text-[#252943]', Icon: CheckCircle2 },
  neutral: { cls: 'bg-[#FFFFFF] text-[#252943]', Icon: AlertTriangle },
};

/**
 * A full-sentence explanation of a record's current status inside an accordion: right aligned,
 * with an icon, on a background in the status tone (payment and delivery panels, owner 2026-11-28).
 */
export function StatusNote({ tone, text, icon }: { tone: NoteTone; text: string; icon?: LucideIcon }) {
  const t = TONES[tone];
  const Icon = icon ?? t.Icon;
  return (
    <p className={`motion-appear flex items-start gap-1.5 rounded-container p-2 text-xs text-right ${t.cls}`}>
      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span className="whitespace-pre-line break-words">{text}</span>
    </p>
  );
}
