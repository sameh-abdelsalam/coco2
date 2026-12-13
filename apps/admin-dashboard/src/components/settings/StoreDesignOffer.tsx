import React, { useRef, useState } from 'react';
import { BadgeCheck, ClipboardList, ImagePlus, Link2, StickyNote, Upload, X } from 'lucide-react';
import { cn } from 'cn';
import { FieldError, inputCls, textareaCls } from '@/components/common/form';
import { Card } from '@/components/ui/card';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { IMAGE_ACCEPT, isAcceptedImage } from '@/lib/images';
import { useLastSeen } from '@/lib/last-seen';
import { useLiveTick } from '@/lib/live-areas';
import { notify } from '@/lib/notify';
import { StyleGiftCard } from './StyleGiftCard';
import { ApiError, errorMessage } from '@/lib/api/client';
import { uploadImage } from '@/lib/api/uploads-api';
import { formatCairoTime } from '@/lib/order-dates';
import { fetchDesignRequests, fetchSubscription, sendDesignRequest, type DesignRequest } from '@/lib/api/subscription-api';

const MAX_SHOTS = 5;

const STATUS: Record<DesignRequest['status'], { label: string; cls: string }> = {
  new: { label: 'تم استلام الطلب', cls: 'bg-amber-50 text-amber-800' },
  in_progress: { label: 'قيد التنفيذ', cls: 'bg-[var(--c-brand-soft)] text-[var(--c-brand)]' },
  done: { label: 'تم التنفيذ', cls: 'bg-[var(--c-brand-soft)] text-[var(--c-brand)]' },
  rejected: { label: 'تعذر التنفيذ', cls: 'bg-rose-50 text-rose-700' },
};

/**
 * "Store style" tab: the platform team designs the store like one the merchant likes, free for a
 * subscribed store (owner 2026-12-07). One open request at a time; its status and reply show here.
 */
export const StoreDesignOffer: React.FC = () => {
  const [again, setAgain] = useState(0);
  const sub = useLastSeen('subscription', fetchSubscription, useLiveTick('subscription'));
  const reqs = useLastSeen('design-requests', fetchDesignRequests, again + useLiveTick('design-requests'));
  const [link, setLink] = useState('');
  const [notes, setNotes] = useState('');
  const [shots, setShots] = useState<string[]>([]);
  const [uploading, setUploading] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const subscribed = !!sub.data?.active;
  const list = reqs.data?.data ?? [];
  const open = list.find((r) => r.status === 'new' || r.status === 'in_progress');
  const locked = !subscribed || !!open;

  const addFiles = async (files: FileList | null) => {
    const picked = Array.from(files ?? [])
      .filter(isAcceptedImage)
      .slice(0, MAX_SHOTS - shots.length - uploading);
    if (!picked.length) return;
    setUploading((n) => n + picked.length);
    await Promise.all(
      picked.map((f) =>
        uploadImage(f)
          .then((url) => setShots((prev) => [...prev, url].slice(0, MAX_SHOTS)))
          .catch((e) => notify.error('تعذر رفع الصورة', { description: errorMessage(e) }))
          .finally(() => setUploading((n) => n - 1)),
      ),
    );
  };

  const send = async () => {
    const e: Record<string, string> = {};
    if (!/^https?:\/\/\S+\.\S+/.test(link.trim())) e.link = 'اكتب رابط متجر صحيحًا، مثل https://example.com.';
    if (!shots.length) e.images = 'ارفع صورة واحدة على الأقل.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setSending(true);
    try {
      await sendDesignRequest(link.trim(), shots, notes.trim());
      notify.success('تم إرسال طلب التصميم', { description: 'يتواصل فريق المنصة لتنفيذه، وتظهر حالة الطلب هنا.' });
      setLink('');
      setNotes('');
      setShots([]);
      setAgain((n) => n + 1);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields);
      notify.error('تعذر إرسال الطلب', { description: errorMessage(err) });
    } finally {
      setSending(false);
    }
  };

  if (!sub.data && !sub.error)
    return (
      <div className="flex justify-center py-8">
        <DotsSpinner className="text-[var(--c-brand)]" />
      </div>
    );

  return (
    <div className="motion-stagger space-y-3">
      <StyleGiftCard subscribed={subscribed} />

      {list.length > 0 && (
        <Card icon={ClipboardList} title="طلباتك" description="حالة كل طلب ورد فريق المنصة عليه.">
          <div className="space-y-2">
            {list.map((r) => (
              <div key={r.id} className="p-3 rounded-container border border-[var(--c-line)] space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <a href={r.link} target="_blank" rel="noreferrer" dir="ltr" className="text-xs text-[var(--c-brand)] hover:text-[var(--c-brand)] break-all">
                    {r.link}
                  </a>
                  <span className={cn('px-2 py-0.5 rounded-control text-[11px] font-medium', STATUS[r.status].cls)}>{STATUS[r.status].label}</span>
                </div>
                <p className="text-[11px] text-[var(--c-muted)] tabular-nums">أُرسل في {formatCairoTime(r.createdAt)}</p>
                {r.reply && <p className="text-xs text-[var(--c-text)] bg-[var(--c-surface-2)] rounded-control p-2">رد فريق المنصة: {r.reply}</p>}
              </div>
            ))}
          </div>
        </Card>
      )}

      {subscribed && open ? (
        <div role="status" className="flex items-start gap-2 p-3 rounded-container border border-[var(--c-brand-soft)] bg-[var(--c-surface-2)] text-[var(--c-brand)] text-sm">
          <BadgeCheck className="w-4 h-4 mt-0.5 shrink-0" />
          يوجد طلب تصميم قيد التنفيذ. يمكن إرسال طلب جديد بعد انتهائه.
        </div>
      ) : (
        <>
          <Card icon={Link2} title="ضع رابط متجر يعجبك" description="أي متجر يعجبك تصميمه، انسخ رابطه وضعه هنا.">
            <div className="max-w-xl space-y-1.5">
              <input
                value={link}
                onChange={(e) => setLink(e.target.value)}
                disabled={locked}
                dir="ltr"
                placeholder="https://example.com"
                aria-label="رابط المتجر"
                aria-invalid={!!errors.link}
                className={cn(inputCls, 'text-right disabled:opacity-60 disabled:cursor-not-allowed', errors.link && 'border-rose-400')}
              />
              <FieldError message={errors.link} />
            </div>
          </Card>

          <Card icon={ImagePlus} title="ارفع صورًا منه" description={`لقطات شاشة للصفحة الرئيسية وصفحة المنتج، حتى ${MAX_SHOTS} صور.`}>
            <div className="space-y-1.5">
              <div className="flex flex-wrap gap-2">
                {shots.map((src, i) => (
                  <div key={src} className="relative w-24 h-24">
                    <img src={src} alt={`لقطة ${i + 1}`} className="w-full h-full object-cover rounded-container border border-[var(--c-line)]" />
                    <button
                      type="button"
                      onClick={() => setShots((prev) => prev.filter((x) => x !== src))}
                      aria-label={`حذف اللقطة ${i + 1}`}
                      className="absolute -top-1.5 -left-1.5 w-6 h-6 rounded-full bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-rose-600 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                {Array.from({ length: uploading }, (_, i) => (
                  <div key={`up-${i}`} className="w-24 h-24 rounded-container border border-[var(--c-line)] flex items-center justify-center">
                    <DotsSpinner className="text-[var(--c-brand)]" />
                  </div>
                ))}
                {shots.length + uploading < MAX_SHOTS && (
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    disabled={locked}
                    className="motion-micro w-24 h-24 rounded-container border border-dashed border-[var(--c-brand)] bg-[var(--c-brand-soft)]/40 hover:bg-[var(--c-brand-soft)] text-[var(--c-brand)] flex flex-col items-center justify-center gap-1 text-xs font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Upload className="w-5 h-5" />
                    أضف صورة
                  </button>
                )}
                <input
                  ref={fileRef}
                  type="file"
                  multiple
                  accept={IMAGE_ACCEPT}
                  className="hidden"
                  onChange={(e) => {
                    void addFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
              </div>
              <FieldError message={errors.images} />
            </div>
          </Card>

          <Card icon={StickyNote} title="ملاحظات" description="أي تفاصيل تساعد فريق المنصة، مثل الألوان أو الأقسام المطلوبة. اختياري.">
            <div className="max-w-xl space-y-1.5">
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value.slice(0, 1000))}
                disabled={locked}
                rows={3}
                aria-label="ملاحظات"
                className={cn(textareaCls, 'disabled:opacity-60 disabled:cursor-not-allowed')}
              />
              <FieldError message={errors.notes} />
            </div>
            <div className="flex justify-end mt-4">
              <button
                type="button"
                onClick={send}
                disabled={locked || sending || uploading > 0}
                className="motion-micro motion-press min-w-36 h-10 px-6 flex items-center justify-center bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] text-sm font-medium rounded-control cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {sending ? <DotsSpinner /> : 'اطلب التصميم'}
              </button>
            </div>
          </Card>
        </>
      )}
    </div>
  );
};
