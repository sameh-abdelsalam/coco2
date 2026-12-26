// The pieces every checkout step shares, in the form's colors (--coco-*), so a theme's look and a
// landing page's form stay the same from the first step to the last.

import React from 'react';
import { ArrowRight } from 'lucide-react';

/** 16px on a phone: Safari zooms the page into any smaller field. */
export const inputCls =
  'w-full min-h-12 rounded-(--coco-radius) bg-(--coco-surface-2) border border-(--coco-line) text-(--coco-text) text-base sm:text-sm placeholder:text-(--coco-faint) focus:outline-none focus:border-(--coco-accent) aria-invalid:border-red-400';

export const primaryCls =
  'w-full sm:w-auto min-h-12 px-8 py-3 rounded-(--coco-radius) bg-(--coco-accent) hover:bg-(--coco-accent-hover) text-(--coco-accent-ink) font-bold text-sm sm:text-base transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2';

export const StepHead: React.FC<{ title: string; text: string }> = ({ title, text }) => (
  <div>
    <h2 className="text-lg font-bold text-(--coco-text)">{title}</h2>
    <p className="text-sm text-(--coco-muted) mt-1">{text}</p>
  </div>
);

/** The step's one next button, with the way back beside it (under it on a phone). */
export const StepActions: React.FC<{ onBack?: () => void; backLabel?: string; children: React.ReactNode }> = ({ onBack, backLabel, children }) => (
  <div className="pt-4 border-t border-(--coco-line) flex flex-col-reverse sm:flex-row items-center justify-between gap-2">
    {onBack ? (
      <button
        type="button"
        onClick={onBack}
        className="w-full sm:w-auto min-h-12 px-4 rounded-(--coco-radius) text-(--coco-text-2) hover:bg-(--coco-soft-2) text-sm transition-colors cursor-pointer flex items-center justify-center gap-1.5"
      >
        <ArrowRight className="w-4 h-4" />
        <span>{backLabel}</span>
      </button>
    ) : (
      <span />
    )}
    {children}
  </div>
);

export const FieldError: React.FC<{ id: string; message?: string }> = ({ id, message }) =>
  message ? (
    <p id={id} role="alert" className="text-xs text-(--coco-danger) mt-1.5">
      {message}
    </p>
  ) : null;
