import React from 'react';
import { cn } from 'cn';

/** A tinted box with a title, an optional hint and icon, and content. */
export const Box: React.FC<{ title: string; hint?: string; tone?: 'plain' | 'warn' | 'info'; icon?: React.ReactNode; children?: React.ReactNode; aside?: React.ReactNode }> = ({
  title,
  hint,
  tone = 'plain',
  icon,
  children,
  aside,
}) => (
  <div
    className={cn(
      'rounded-container border p-3 space-y-2',
      tone === 'warn' ? 'bg-amber-50 border-amber-300' : tone === 'info' ? 'bg-sky-50/60 border-sky-200' : 'bg-[var(--c-surface-2)] border-[var(--c-line)]',
    )}
  >
    <div className="flex items-start justify-between gap-3">
      <div className="flex items-start gap-2">
        {icon}
        <div>
          <span className="block text-sm font-bold text-[var(--c-text)]">{title}</span>
          {hint && <span className="block text-xs text-[var(--c-text-2)] mt-0.5 leading-relaxed">{hint}</span>}
        </div>
      </div>
      {aside}
    </div>
    {children}
  </div>
);

/** A plain or numbered list of short lines. */
export const Bullets: React.FC<{ items: string[]; ordered?: boolean }> = ({ items, ordered }) => {
  const Tag = ordered ? 'ol' : 'ul';
  return (
    <Tag className={cn('space-y-1.5 text-xs text-[var(--c-text)] leading-relaxed pr-5', ordered ? 'list-decimal' : 'list-disc')}>
      {items.map((i) => (
        <li key={i}>{i}</li>
      ))}
    </Tag>
  );
};

/** A chat bubble that shows the message the customer sees. */
export const Bubble: React.FC<{ from: 'customer' | 'store'; text: string }> = ({ from, text }) => (
  <div className={cn('flex', from === 'store' ? 'justify-start' : 'justify-end')}>
    <span
      className={cn(
        'max-w-[85%] px-3 py-2 text-xs leading-relaxed shadow-xs',
        from === 'store'
          ? 'bg-[var(--c-surface)] border border-[var(--c-line)] rounded-container rounded-tr-badge'
          : 'bg-[var(--c-wa-out)] text-[var(--c-text)] rounded-container rounded-tl-badge',
      )}
    >
      {text}
    </span>
  </div>
);
