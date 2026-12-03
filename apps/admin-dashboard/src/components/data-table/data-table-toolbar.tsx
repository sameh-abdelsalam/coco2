import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { Search } from 'lucide-react';

/* ------------------------------------------------------------------ */
/* Toolbar: search on the right (RTL), primary create button on left   */
/* ------------------------------------------------------------------ */

interface DataTableToolbarProps {
  search: string;
  onSearchChange: (v: string) => void;
  searchPlaceholder: string;
  primaryAction?: { label: string; icon: LucideIcon; onClick: () => void };
  children?: React.ReactNode;
}

export const DataTableToolbar: React.FC<DataTableToolbarProps> = ({ search, onSearchChange, searchPlaceholder, primaryAction, children }) => (
  <div className="bg-white rounded-surface p-3 sm:p-3.5 border border-[#DEE0ED] shadow-xs flex flex-col md:flex-row items-center justify-between gap-3">
    <div className="relative w-full md:w-96">
      <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#252943]" />
      <input
        type="search"
        value={search}
        onChange={(e) => onSearchChange(e.target.value)}
        placeholder={searchPlaceholder}
        aria-label={searchPlaceholder}
        className="w-full h-9 pr-10 pl-4 rounded-container bg-white border border-[#DEE0ED] text-xs text-[#252943] placeholder:text-[#252943] focus:outline-none focus:border-[#C9E825] focus:ring-1 focus:ring-[#C9E825] shadow-2xs"
      />
    </div>
    <div className="flex items-center gap-2.5 w-full md:w-auto shrink-0 justify-end">
      {children}
      {primaryAction && (
        <button
          type="button"
          onClick={primaryAction.onClick}
          className="w-full md:w-auto justify-center bg-[#3A4EFB] hover:bg-[#33A4FA] text-white text-xs font-bold px-4 py-2 rounded-control flex items-center gap-1.5 cursor-pointer shadow-xs"
        >
          <primaryAction.icon className="w-3.5 h-3.5" />
          <span>{primaryAction.label}</span>
        </button>
      )}
    </div>
  </div>
);
