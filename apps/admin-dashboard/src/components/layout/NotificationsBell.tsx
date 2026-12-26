import { startTransition, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { useNotices } from '@/lib/notices';
import { setTitleUnread } from '@/hooks/use-document-title';

/** The bell (owner, 2026-12-26): opens the notifications page. A red counter shows the unread ones, and it shakes lightly when a new one arrives. */
export function NotificationsBell() {
  const navigate = useNavigate();
  const { unread, loading } = useNotices('');
  useEffect(() => {
    setTitleUnread(unread);
    return () => setTitleUnread(0);
  }, [unread]);
  const [rings, setRings] = useState(0);
  const known = useRef<number | null>(null);
  useEffect(() => {
    if (loading) return;
    if (known.current !== null && unread > known.current) setRings((n) => n + 1);
    known.current = unread;
  }, [unread, loading]);

  return (
    <button
      type="button"
      onClick={() => startTransition(() => void navigate('/notifications'))}
      aria-label={unread ? `الإشعارات: ${unread} غير مقروءة` : 'الإشعارات'}
      title="الإشعارات"
      className="motion-micro relative p-2 text-[var(--c-text)] hover:text-[var(--c-brand)] bg-[var(--c-surface)] hover:bg-[var(--c-brand-soft)] rounded-icon border border-[var(--c-line-strong)] shadow-2xs cursor-pointer"
    >
      <Bell key={rings} className={rings ? 'motion-ring w-4 h-4' : 'w-4 h-4'} />
      {unread > 0 && (
        <span className="absolute -top-1.5 -left-1.5 min-w-[18px] h-[18px] px-1 rounded-badge bg-rose-600 text-white text-[10px] leading-[18px] text-center">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </button>
  );
}
