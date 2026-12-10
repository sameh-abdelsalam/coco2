import React from 'react';
import { SearchSelect } from '@/components/common/SearchSelect';

/** An hour of the day (0-23) as words: 0 midnight, 12 noon, otherwise morning or evening. */
export function hourLabel(h: number): string {
  if (h === 0) return '12 منتصف الليل';
  if (h === 12) return '12 ظهرًا';
  return h < 12 ? `${h} صباحًا` : `${h - 12} مساءً`;
}

const HOURS = Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: hourLabel(h) }));

/** Picks an hour of the day from a list (quiet hours "from" and "to"), never typed. */
export const HourSelect: React.FC<{ label: string; value: number; onChange: (h: number) => void }> = ({ label, value, onChange }) => (
  <div className="flex flex-col gap-1.5">
    <span className="text-xs font-bold text-[#555555]">{label}</span>
    <SearchSelect value={String(value)} onChange={(v) => onChange(Number(v))} options={HOURS} label={label} placeholder="اختر الساعة" />
  </div>
);
