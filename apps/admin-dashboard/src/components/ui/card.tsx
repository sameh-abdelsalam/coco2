import React, { useRef } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from 'cn';
import { useOpenInView } from '@/hooks/use-open-in-view';
import { Collapse } from '@/components/ui/collapse';
import { SmoothHeight } from '@/components/ui/smooth-height';

/**
 * The one card of the dashboard (owner, 2026-12-04). Every card on every page is this card, and it
 * does one job only: never two different jobs in one card, and never a card inside a card.
 *
 * The head is a light green band closed by a dashed green line under the title and the
 * description (owner, 2026-12-04): the job's icon, its title, and one line saying what the card is
 * for in plain words. The icon says what the card is for; cards are never numbered (owner,
 * 2026-12-04). `aside` holds a small status at the far end of the head. The body follows its
 * content's height smoothly, so a card that finishes loading grows instead of jumping.
 *
 * A table inside a card goes in `<CardTable>`: the card is already the frame, so the table carries
 * no border or corners of its own and sits flush against the card's sides.
 *
 * `value` is what is chosen now (a settings step): a small white badge under the description, so long
 * words never push the title (owner, 2026-12-26); beside it from 768px up, where there is room.
 *
 * Pass `onToggle` for a card that opens and closes: the head becomes the button that opens it, with
 * a chevron at its end, and the body opens and closes through `Collapse`. The head keeps exactly the
 * same green band and dashed line, so an opening card and a plain one look the same closed.
 */
export const Card: React.FC<{
  /** The job's icon, drawn white in a green square. Ignored when `iconNode` is given. */
  icon?: React.ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean }>;
  /** For a card about one named thing (a shipping or payment app): its own logo, in place of the icon. */
  iconNode?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  aside?: React.ReactNode;
  /** What is chosen now: words get the badge, a node is drawn as it is. */
  value?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  /** Put on the card's own box, for a card that must know about clicks outside it. */
  containerRef?: React.Ref<HTMLElement>;
  open?: boolean;
  onToggle?: () => void;
  children: React.ReactNode;
}> = ({ icon: Icon, iconNode, title, description, aside, value, className, bodyClassName, containerRef, open, onToggle, children }) => {
  const bodyRef = useRef<HTMLDivElement>(null);
  useOpenInView(!!open, bodyRef, (body) => body.closest('section'));
  const head = (
    <>
      {/* On a phone only a wide `aside` (a record's buttons) goes to a line of its own. */}
      <div className={cn('flex items-start gap-3 min-w-0 max-sm:grow max-sm:basis-48', value && 'grow')}>
        {iconNode ?? (
          <span className="w-8 h-8 shrink-0 rounded-icon bg-[var(--c-brand)] text-[var(--c-on-brand)] flex items-center justify-center">
            {Icon && <Icon className="w-4 h-4" strokeWidth={2} aria-hidden />}
          </span>
        )}
        {/* Takes the free width, so an icon that centres itself stays beside the title. */}
        <div className="min-w-0 grow md:flex md:items-center md:justify-between md:gap-4">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-[var(--c-text)]">{title}</h2>
            {description && <p className="text-xs text-[var(--c-text-2)] mt-0.5 leading-relaxed">{description}</p>}
          </div>
          {value && (
            <div className="mt-2 md:mt-0 md:shrink-0 md:max-w-[45%]">
              {typeof value === 'string' ? (
                <span className="inline-block px-2.5 py-1 rounded-badge border border-[var(--c-brand)]/30 bg-[var(--c-surface)] text-xs font-medium leading-relaxed text-[var(--c-brand)]">
                  {value}
                </span>
              ) : (
                value
              )}
            </div>
          )}
        </div>
      </div>
      <div className={cn('relative flex items-center gap-2 shrink-0 max-sm:max-w-full', value && 'min-h-8')}>
        {aside && <span className="pointer-events-auto min-w-0">{aside}</span>}
        {onToggle && <ChevronDown className={cn('motion-micro w-4 h-4 text-[var(--c-text-2)]', open && 'rotate-180 text-[var(--c-brand)]')} aria-hidden />}
      </div>
    </>
  );
  const headCls =
    'w-full flex max-sm:flex-wrap items-start justify-between gap-3 text-right bg-[var(--c-brand-soft)] border-b border-dashed border-[var(--c-brand)]/50 px-4 sm:px-5 py-3';
  return (
    <section ref={containerRef} className={cn('motion-enter bg-[var(--c-surface)] rounded-surface border border-[var(--c-line)] shadow-xs overflow-hidden', className)}>
      {onToggle ? (
        <header className={cn(headCls, 'relative motion-micro hover:bg-[var(--c-brand-soft)]')}>
          {/* The toggle covers the head behind its content, so an interactive aside keeps its own
              click and the title stays a heading instead of living inside a button. */}
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={!!open}
            aria-label={typeof title === 'string' ? title : 'فتح أو إغلاق القسم'}
            className="absolute inset-0 cursor-pointer rounded-t-surface"
          />
          <div className="pointer-events-none contents">{head}</div>
        </header>
      ) : (
        <header className={headCls}>{head}</header>
      )}
      {onToggle ? (
        <Collapse open={!!open}>
          <div ref={bodyRef} className={cn('p-4 sm:p-5 space-y-4', bodyClassName)}>
            {children}
          </div>
        </Collapse>
      ) : (
        <SmoothHeight className={cn('p-4 sm:p-5 space-y-4', bodyClassName)}>{children}</SmoothHeight>
      )}
    </section>
  );
};

/**
 * A table inside a card. The card is the frame, so the table loses its own border and corners and
 * runs the full width of the card: no container inside a container (owner, 2026-12-04). Put it last
 * in the card and pass `bodyClassName="p-0"` when the table is the card's whole body.
 */
export const CardTable: React.FC<{ className?: string; children: React.ReactNode }> = ({ className, children }) => (
  <div className={cn('-mx-4 sm:-mx-5 border-t border-[var(--c-line)] max-md:px-2 max-md:pb-2 [&_table]:w-full', className)}>{children}</div>
);
