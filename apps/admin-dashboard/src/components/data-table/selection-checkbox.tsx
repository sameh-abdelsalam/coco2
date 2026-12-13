import React, { useEffect, useRef } from 'react';
import type { HeaderCheckState } from './use-row-selection';

/* ------------------------------------------------------------------ */
/* Checkbox (supports the indeterminate state)                         */
/* ------------------------------------------------------------------ */

interface SelectionCheckboxProps {
  state: HeaderCheckState | boolean;
  onChange: () => void;
  label: string;
}

export const SelectionCheckbox: React.FC<SelectionCheckboxProps> = ({ state, onChange, label }) => {
  const ref = useRef<HTMLInputElement>(null);
  const checked = state === true || state === 'checked';
  const indeterminate = state === 'indeterminate';
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      aria-checked={indeterminate ? 'mixed' : checked}
      checked={checked}
      onChange={onChange}
      onClick={(e) => e.stopPropagation()}
      className="w-4 h-4 ms-3 rounded-badge accent-[var(--c-brand)] cursor-pointer align-middle"
    />
  );
};

/** Class to add on a selected <tr>. */
export const selectedRowClass = 'bg-[var(--c-brand-soft)]';
