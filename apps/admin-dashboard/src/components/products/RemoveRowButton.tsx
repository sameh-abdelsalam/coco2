import { Trash2 } from 'lucide-react';

/** Red trash button at the end of an editable row in the product form (disabled when the row is the last one). */
export function RemoveRowButton({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="motion-micro w-9 h-9 shrink-0 rounded-icon border border-rose-300 bg-[var(--c-surface)] text-rose-700 flex items-center justify-center cursor-pointer hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed"
    >
      <Trash2 className="w-3.5 h-3.5" />
    </button>
  );
}
