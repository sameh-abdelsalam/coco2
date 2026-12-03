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
      tone === 'warn' ? 'bg-[#F2F2F2] border-[#1DB954]' : tone === 'info' ? 'bg-[#F2F2F2]/60 border-[#D4D4D4]' : 'bg-[#FFFFFF] border-[#D4D4D4]',
    )}
  >
    <div className="flex items-start justify-between gap-3">
      <div className="flex items-start gap-2">
        {icon}
        <div>
          <span className="block text-sm font-bold text-[#000000]">{title}</span>
          {hint && <span className="block text-xs text-[#000000] mt-0.5 leading-relaxed">{hint}</span>}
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
    <Tag className={cn('space-y-1.5 text-xs text-[#000000] leading-relaxed pr-5', ordered ? 'list-decimal' : 'list-disc')}>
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
        from === 'store' ? 'bg-white border border-[#D4D4D4] rounded-container rounded-tr-badge' : 'bg-[#DCF8C6] text-[#000000] rounded-container rounded-tl-badge',
      )}
    >
      {text}
    </span>
  </div>
);
