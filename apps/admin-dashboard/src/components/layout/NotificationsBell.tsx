import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, PackageX, PackageMinus, ShoppingBag } from 'lucide-react';
import { cn } from 'cn';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { api, errorMessage } from '@/lib/api/client';
import { notify, openPage } from '@/lib/notify';

interface Notice {
  id: number;
  kind: 'low_stock' | 'out_of_stock' | 'store_order' | string;
  title: string;
  body?: string;
  link?: string;
  createdAt: string;
  readAt?: string;
}

const ICONS: Record<string, typeof Bell> = { low_stock: PackageMinus, out_of_stock: PackageX, store_order: ShoppingBag };
const TONES: Record<string, string> = { low_stock: 'text-amber-700 bg-amber-50', out_of_stock: 'text-rose-700 bg-rose-50', store_order: 'text-[#0B5E3B] bg-[#EAF7F0]' };
const timeFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
/** The notice's time; a missing or broken date shows nothing instead of breaking the list. */
const noticeTime = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : timeFmt.format(d);
};

/** How often the bell asks the server for new notifications while the dashboard is open. */
const REFRESH_MS = 60_000;

/**
 * The notifications center behind the bell (owner, 2026-11-29): low and finished stock and new
 * store orders, from GET /admin/notifications. A red counter shows the unread ones; opening one
 * marks it read and opens its record; "تعليم الكل كمقروء" clears the counter.
 */
export function NotificationsBell() {
  const [list, setList] = useState<Notice[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api<{ data: Notice[]; unread: number }>('GET', '/admin/notifications');
      setList(res.data);
      setUnread(res.unread);
    } catch {
      // A member without access or a short network loss: the bell stays as it was.
    }
  }, []);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), REFRESH_MS);
    return () => window.clearInterval(t);
  }, [load]);

  const markRead = async (ids: number[]) => {
    try {
      await api('POST', '/admin/notifications/read', { ids });
      await load();
    } catch (e) {
      notify.error('تعذّر تحديث التنبيهات', { description: errorMessage(e) });
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) void load();
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={unread ? `التنبيهات: ${unread} غير مقروءة` : 'التنبيهات'}
          className="relative p-2 text-[#333333] hover:text-black bg-white hover:bg-[#EAF7F0] rounded-icon transition border border-[#A8A8A8] shadow-2xs cursor-pointer"
        >
          <Bell className="w-4 h-4" />
          {unread > 0 && (
            <span className="absolute -top-1.5 -left-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] leading-[18px] text-center">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0 overflow-hidden" dir="rtl">
        <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-[#C8C8C8] bg-[#EAF7F0]">
          <span className="text-sm text-[#333333]">التنبيهات</span>
          {unread > 0 && (
            <button type="button" onClick={() => void markRead([])} className="motion-micro inline-flex items-center gap-1 text-[11px] text-[#0B5E3B] cursor-pointer">
              <CheckCheck className="w-3.5 h-3.5" />
              تعليم الكل كمقروء
            </button>
          )}
        </div>
        {list.length === 0 ? (
          <p className="px-3 py-8 text-center text-xs text-[#737373]">لا توجد تنبيهات بعد. تظهر هنا طلبات المتجر الجديدة وتنبيهات المخزون.</p>
        ) : (
          <ul className="max-h-96 overflow-y-auto divide-y divide-[#C8C8C8]">
            {list.map((n) => {
              const Icon = ICONS[n.kind] ?? Bell;
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => {
                      if (!n.readAt) void markRead([n.id]);
                      setOpen(false);
                      if (n.link) openPage(n.link);
                    }}
                    className={cn('motion-micro w-full text-right flex items-start gap-2.5 px-3 py-2.5 cursor-pointer', !n.readAt && 'bg-[#F4FBF7]')}
                  >
                    <span className={cn('shrink-0 w-8 h-8 rounded-icon flex items-center justify-center', TONES[n.kind] ?? 'text-[#333333] bg-[#EAF7F0]')}>
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs text-[#333333]">{n.title}</span>
                      {n.body && <span className="block text-[11px] text-[#555555] leading-relaxed">{n.body}</span>}
                      <span className="block text-[10px] text-[#737373] mt-0.5">{noticeTime(n.createdAt)}</span>
                    </span>
                    {!n.readAt && <span className="shrink-0 mt-1.5 w-2 h-2 rounded-full bg-[#0F9D58]" aria-label="غير مقروء" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
