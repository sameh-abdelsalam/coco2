import type React from 'react';

export interface AccordionField {
  label: string;
  value?: React.ReactNode;
  /** Render the value left-to-right (phone numbers). */
  ltr?: boolean;
}

/**
 * Details inside a table accordion: all labels in one row, one straight divider
 * across the full width under them, then the values in the same columns.
 */
export function AccordionFields({ fields }: { fields: AccordionField[] }) {
  const columns = { gridTemplateColumns: `repeat(${fields.length}, minmax(0, 1fr))` };
  const empty = (v: React.ReactNode) => v === undefined || v === null || v === '';
  return (
    <div className="motion-enter w-full text-center text-xs">
      <div className="grid gap-x-4 pb-1.5 mb-2 border-b border-[#0F9D58]/30 text-[12.5px] text-[#555555]" style={columns}>
        {fields.map((f) => (
          <span key={f.label} className="min-w-0">
            {f.label}
          </span>
        ))}
      </div>
      <div className="grid gap-x-4 items-start" style={columns}>
        {fields.map((f) => (
          <span key={f.label} className="min-w-0 font-bold text-[#333333] whitespace-normal break-words" dir={f.ltr && !empty(f.value) ? 'ltr' : undefined}>
            {empty(f.value) ? <span className="font-normal text-[#737373]">غير متوفر</span> : f.value}
          </span>
        ))}
      </div>
    </div>
  );
}
