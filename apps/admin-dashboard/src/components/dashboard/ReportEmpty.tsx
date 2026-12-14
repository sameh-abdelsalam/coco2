/** The one line a report card shows when its period has nothing to list. */
export function ReportEmpty({ text }: { text: string }) {
  return <p className="text-xs text-[var(--c-muted)] text-center py-6">{text}</p>;
}
