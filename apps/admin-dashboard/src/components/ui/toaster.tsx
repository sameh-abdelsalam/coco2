import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { cn } from 'cn';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { notify, useToasts, type NotifyType, type Toast } from '@/lib/notify';
import { observeSize } from '@/lib/observe-size';
import { isAppFailure } from '@/lib/unexpected-error';

/** Newest toasts drawn; older ones wait (and expire) out of sight. */
const VISIBLE = 4;
/** Collapsed stack: how far each card behind peeks out, and how much it shrinks. */
const PEEK = 10;
const SHRINK = 0.05;
/** Space between cards when the stack is open. */
const GAP = 8;
/** Dragging a card this far sideways closes it. */
const SWIPE_CLOSE = 80;

/** Every toast looks the same (surface card, lime icon); the icon tells the type apart. */
const TYPE_ICON: Record<NotifyType, React.ReactNode> = {
  success: <CheckCircle2 className="w-4 h-4" />,
  error: <XCircle className="w-4 h-4" />,
  warning: <AlertTriangle className="w-4 h-4" />,
  info: <Info className="w-4 h-4" />,
  loading: <DotsSpinner />,
};

/**
 * The notifications stack at the bottom left (mounted once in the app shell). Collapsed, the newest
 * card is in front and the next ones peek out behind it, smaller; hovering opens the stack and pauses
 * every timer. A card can be closed with its button or by dragging it sideways.
 */
export function Toaster() {
  const all = useToasts();
  const shown = all.slice(0, VISIBLE);
  const [open, setOpen] = useState(false);
  const [heights, setHeights] = useState<Record<string, number>>({});

  // The safety net: anything of the dashboard that fails unexpectedly, and the internet connection,
  // always tell the user; browser notes and extensions do not (isAppFailure).
  useEffect(() => {
    const onError = (e: ErrorEvent | PromiseRejectionEvent) =>
      isAppFailure(e) && notify.error('حدث خطأ غير متوقع', { description: 'حاول مرة أخرى. إذا تكرر الخطأ فأعد تحميل الصفحة.', group: 'unexpected' });
    const offline = () => notify.warning('انقطع الاتصال بالإنترنت', { description: 'التغييرات تبقى في هذه الصفحة حتى يعود الاتصال.', duration: 0, group: 'network' });
    const online = () => notify.success('عاد الاتصال بالإنترنت', { group: 'network' });
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onError);
    window.addEventListener('offline', offline);
    window.addEventListener('online', online);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onError);
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', online);
    };
  }, []);

  const measure = useCallback((id: string, h: number) => setHeights((prev) => (prev[id] === h ? prev : { ...prev, [id]: h })), []);
  const hover = (on: boolean) => {
    setOpen(on);
    notify.pause(on);
  };

  // The stack unmounts when its last card closes, so mouseleave/blur never come: without this the
  // timers stay paused and the next toasts never expire.
  const empty = shown.length === 0;
  useEffect(() => {
    if (!empty) return;
    setOpen(false);
    notify.pause(false);
  }, [empty]);

  // Forget the heights of toasts that are gone.
  useEffect(() => {
    setHeights((prev) => {
      const gone = Object.keys(prev).filter((id) => !all.some((t) => t.id === id));
      if (gone.length === 0) return prev;
      const next = { ...prev };
      gone.forEach((id) => delete next[id]);
      return next;
    });
  }, [all]);

  const frontHeight = heights[shown[0]?.id] ?? 48;
  // Distance of each card from the bottom when the stack is open.
  const offsets = shown.map((_, i) => shown.slice(0, i).reduce((s, t) => s + (heights[t.id] ?? 48) + GAP, 0));
  const areaHeight = open ? offsets[shown.length - 1] + (heights[shown[shown.length - 1]?.id] ?? 48) : frontHeight + PEEK * Math.min(shown.length - 1, 2);

  if (shown.length === 0) return null;
  return (
    <section
      aria-label="الإشعارات"
      className="fixed bottom-4 left-4 z-[200] w-[min(24rem,calc(100vw-2rem))]"
      style={{ height: areaHeight }}
      onMouseEnter={() => hover(true)}
      onMouseLeave={() => hover(false)}
      onFocus={() => hover(true)}
      onBlur={(e) => {
        // Moving focus between the cards' buttons keeps the stack open.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) hover(false);
      }}
    >
      {shown.map((t, i) => (
        <ToastCard key={t.id} toast={t} index={i} open={open} offset={offsets[i]} frontHeight={frontHeight} onMeasure={measure} />
      ))}
    </section>
  );
}

function ToastCard({
  toast: t,
  index,
  open,
  offset,
  frontHeight,
  onMeasure,
}: {
  toast: Toast;
  index: number;
  open: boolean;
  offset: number;
  frontHeight: number;
  onMeasure: (id: string, h: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ start: number; dx: number } | null>(null);
  const behind = !open && index > 0;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    return observeSize(el, () => onMeasure(t.id, el.offsetHeight));
  }, [t.id, onMeasure]);

  const y = open ? -offset : -index * PEEK;
  const scale = open ? 1 : 1 - index * SHRINK;
  const dx = drag?.dx ?? 0;
  const transform = t.closing ? `translate3d(-110%, ${y}px, 0) scale(${scale})` : `translate3d(${dx}px, ${y}px, 0) scale(${scale})`;
  const opacity = t.closing ? 0 : !open && index > 2 ? 0 : drag ? Math.max(1 - Math.abs(dx) / (SWIPE_CLOSE * 2), 0.3) : 1;

  return (
    <div
      ref={ref}
      role={t.type === 'error' ? 'alert' : 'status'}
      aria-live={t.type === 'error' ? 'assertive' : 'polite'}
      inert={behind || t.closing}
      aria-hidden={behind || t.closing || undefined}
      data-closing={t.closing ? 'true' : undefined}
      data-swiping={drag ? 'true' : undefined}
      dir="rtl"
      // The intro site look (owner, 2026-12-13): surface card, lime edge and icon; text from the theme so both looks read.
      className="motion-toast absolute bottom-0 inset-x-0 origin-bottom bg-[var(--c-surface)] text-[var(--c-text)] border border-[var(--c-brand)]/40 rounded-bar shadow-[0_10px_28px_-8px_rgba(0,0,0,0.35)] touch-pan-y select-none"
      style={{
        transform,
        opacity,
        zIndex: 100 - index,
        // Cards behind the front one take its height, so only their edge shows.
        height: behind ? frontHeight : undefined,
        overflow: behind ? 'hidden' : undefined,
      }}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        setDrag({ start: e.clientX, dx: 0 });
      }}
      onPointerMove={(e) => drag && setDrag({ ...drag, dx: e.clientX - drag.start })}
      onPointerUp={() => {
        if (drag && Math.abs(drag.dx) > SWIPE_CLOSE) notify.close(t.id);
        setDrag(null);
      }}
      onPointerCancel={() => setDrag(null)}
    >
      <div className={cn('flex items-center gap-2.5 px-3 py-2', behind && 'opacity-0')}>
        <span className="shrink-0 w-6 h-6 rounded-icon bg-[var(--c-brand)] text-[var(--c-on-brand)] flex items-center justify-center">{TYPE_ICON[t.type]}</span>
        <div className="min-w-0 flex-1 text-right">
          <p className="text-sm font-bold text-[var(--c-text)] leading-snug [font-feature-settings:'ss01']">
            {t.title}
            {t.count > 1 && <span className="mr-1.5 px-1.5 py-0.5 rounded-badge bg-[var(--c-brand)] text-[11px] text-[var(--c-on-brand)] align-middle">{t.count}</span>}
          </p>
          {t.description && <p className="mt-0.5 text-xs text-[var(--c-text-2)] leading-relaxed">{t.description}</p>}
          {t.action && (
            <button
              type="button"
              onClick={() => {
                t.action!.onClick();
                notify.close(t.id);
              }}
              className="motion-micro motion-press mt-1.5 px-2.5 py-1 rounded-control text-xs font-bold bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] cursor-pointer"
            >
              {t.action.label}
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => notify.close(t.id)}
          aria-label="إغلاق الإشعار"
          className="motion-micro shrink-0 w-6 h-6 rounded-icon flex items-center justify-center text-[var(--c-muted)] hover:text-[var(--c-text)] hover:bg-[var(--c-surface-2)] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
