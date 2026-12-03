import { Trash2 } from 'lucide-react';

/** Red trash button at the end of an editable row in the product form (disabled when the row is the last one). */
export function RemoveRowButton({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="motion-micro w-9 h-9 shrink-0 rounded-icon border border-[#252943] bg-white text-[#252943] flex items-center justify-center cursor-pointer hover:bg-[#F1F2F8] disabled:opacity-40 disabled:cursor-not-allowed"
    >
      <Trash2 className="w-3.5 h-3.5" />
    </button>
  );
}
