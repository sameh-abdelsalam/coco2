import React from 'react';
import { SearchSelect } from '@/components/common/SearchSelect';

/** An hour of the day (0-23) in 12 hours with AM / PM (owner, 2026-12-13). */
export function hourLabel(h: number): string {
  return `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
}

export const HOURS = Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: hourLabel(h) }));

/** Picks an hour of the day from a list (quiet hours "from" and "to"), never typed. */
export const HourSelect: React.FC<{ label: string; value: number; onChange: (h: number) => void }> = ({ label, value, onChange }) => (
  <div className="flex flex-col gap-1.5">
    <span className="text-xs font-bold text-[var(--c-text-2)]">{label}</span>
    <SearchSelect value={String(value)} onChange={(v) => onChange(Number(v))} options={HOURS} label={label} placeholder="اختر الساعة" />
  </div>
);
