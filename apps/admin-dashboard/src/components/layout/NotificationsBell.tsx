import { useState } from 'react';
import { Bell, X } from 'lucide-react';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { NoticesList } from '@/components/common/NoticesList';
import { usePresence } from '@/hooks/use-presence';
import { useNotices } from '@/lib/notices';

/**
 * The bell (owner, 2026-11-29; every event 2026-12-08; a large window 2026-12-10): every notification
 * of the store in one large floating window, while each page's «الإشعارات» tab shows only its own.
 * A red counter shows the unread ones.
 */
export function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const { data, unread, reload, failed, loading } = useNotices('');
  const presence = usePresence(open || null);
  const close = () => setOpen(false);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          void reload();
        }}
        aria-label={unread ? `الإشعارات: ${unread} غير مقروءة` : 'الإشعارات'}
        className="motion-micro relative p-2 text-[#333333] hover:text-[#0B5E3B] bg-white hover:bg-[#EAF7F0] rounded-icon border border-[#A8A8A8] shadow-2xs cursor-pointer"
      >
        <Bell className="w-4 h-4" />
        {unread > 0 && (
          <span className="absolute -top-1.5 -left-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] leading-[18px] text-center">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {presence.mounted && (
        <ModalOverlay onClose={presence.state === 'closed' ? undefined : close}>
          <div
            data-state={presence.state}
            className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-3 sm:p-6 z-[100] backdrop-blur-sm"
            onClick={presence.state === 'closed' ? undefined : close}
            role="presentation"
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="كل الإشعارات"
              dir="rtl"
              onClick={(e) => e.stopPropagation()}
              data-state={presence.state}
              className="motion-dialog bg-white rounded-surface border border-[#C8C8C8] shadow-xl w-full max-w-5xl h-full flex flex-col overflow-hidden"
            >
              <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#C8C8C8]">
                <h2 className="inline-flex items-center gap-2 text-base text-[#333333]">
                  <Bell className="w-4 h-4 text-[#0F9D58]" />
                  كل الإشعارات
                </h2>
                <button
                  type="button"
                  disabled={presence.state === 'closed'}
                  onClick={close}
                  aria-label="إغلاق"
                  className="motion-micro p-1.5 rounded-icon border border-[#C8C8C8] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-3">
                <NoticesList
                  list={data}
                  unread={unread}
                  page=""
                  onChanged={() => void reload()}
                  onOpen={close}
                  failed={failed}
                  loading={loading}
                  onRetry={() => void reload()}
                  empty="لا توجد إشعارات بعد. تظهر هنا الطلبات وردود العملاء والشحن والمخزون والرسائل والاشتراك."
                />
              </div>
            </div>
          </div>
        </ModalOverlay>
      )}
    </>
  );
}
