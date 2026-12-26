import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { notify, useToasts, type NotifyType, type Toast } from '@/lib/notify';
import { isAppFailure } from '@/lib/unexpected-error';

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
 * The floating message at the bottom left (mounted once in the app shell). One at a time, never cards
 * behind each other (owner, 2026-12-26): the newest shows, and an older one that has not expired comes
 * back once it closes. The pointer over it pauses the timers; its button or a sideways drag closes it.
 */
export function Toaster() {
  const shown = useToasts()[0];

  // The safety net: anything of the dashboard that fails unexpectedly, and the internet connection,
  // always tell the user; browser notes and extensions do not (isAppFailure).
  useEffect(() => {
    const onError = (e: ErrorEvent | PromiseRejectionEvent) =>
      isAppFailure(e) && notify.error('حدث خطأ غير متوقع', { description: 'حاول مرة أخرى. إذا تكرر الخطأ فأعد تحميل الصفحة.', group: 'unexpected', always: true });
    const offline = () => notify.warning('انقطع الاتصال بالإنترنت', { description: 'التغييرات تبقى في هذه الصفحة حتى يعود الاتصال.', duration: 0, group: 'network', always: true });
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

  // A card goes without a mouseleave or blur: the next one waits only while the pointer really is over it.
  const box = useRef<HTMLElement>(null);
  const id = shown?.id;
  useEffect(() => notify.pause(!!box.current?.matches(':hover')), [id]);

  if (!shown) return null;
  return (
    <section
      ref={box}
      aria-label="الإشعارات"
      className="fixed bottom-4 left-4 z-[200] w-[min(24rem,calc(100vw-2rem))]"
      onMouseEnter={() => notify.pause(true)}
      onMouseLeave={() => notify.pause(false)}
      onFocus={() => notify.pause(true)}
      onBlur={(e) => {
        // Moving focus between the card's buttons keeps it paused.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) notify.pause(false);
      }}
    >
      <ToastCard key={shown.id} toast={shown} />
    </section>
  );
}

function ToastCard({ toast: t }: { toast: Toast }) {
  const [drag, setDrag] = useState<{ start: number; dx: number } | null>(null);
  const dx = drag?.dx ?? 0;

  return (
    <div
      role={t.type === 'error' ? 'alert' : 'status'}
      aria-live={t.type === 'error' ? 'assertive' : 'polite'}
      inert={t.closing}
      aria-hidden={t.closing || undefined}
      data-closing={t.closing ? 'true' : undefined}
      data-swiping={drag ? 'true' : undefined}
      dir="rtl"
      // The intro site look (owner, 2026-12-13): surface card, lime edge and icon; text from the theme so both looks read.
      className="motion-toast origin-bottom bg-[var(--c-surface)] text-[var(--c-text)] border border-[var(--c-brand)]/40 rounded-bar shadow-[0_10px_28px_-8px_rgba(0,0,0,0.35)] touch-pan-y select-none"
      style={{
        transform: t.closing ? 'translate3d(-110%, 0, 0)' : `translate3d(${dx}px, 0, 0)`,
        opacity: t.closing ? 0 : drag ? Math.max(1 - Math.abs(dx) / (SWIPE_CLOSE * 2), 0.3) : 1,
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
      <div className="flex items-center gap-2.5 px-3 py-2">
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
