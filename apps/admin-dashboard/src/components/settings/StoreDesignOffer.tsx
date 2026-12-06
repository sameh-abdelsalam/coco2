import React, { useRef, useState } from 'react';
import { BadgeCheck, ClipboardList, Gift, ImagePlus, Info, Link2, Palette, StickyNote, Upload, X } from 'lucide-react';
import { cn } from 'cn';
import { FieldError, inputCls, textareaCls } from '@/components/common/form';
import { Card } from '@/components/ui/card';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { IMAGE_ACCEPT, isAcceptedImage } from '@/lib/images';
import { useLastSeen } from '@/lib/last-seen';
import { notify, openPage } from '@/lib/notify';
import { ApiError, errorMessage } from '@/lib/api/client';
import { uploadImage } from '@/lib/api/uploads-api';
import { formatCairoTime } from '@/lib/order-dates';
import { fetchDesignRequests, fetchSubscription, sendDesignRequest, type DesignRequest } from '@/lib/api/subscription-api';

const MAX_SHOTS = 5;

const STATUS: Record<DesignRequest['status'], { label: string; cls: string }> = {
  new: { label: 'تم استلام الطلب', cls: 'bg-amber-50 text-amber-800' },
  in_progress: { label: 'قيد التنفيذ', cls: 'bg-[#EAF7F0] text-[#0B5E3B]' },
  done: { label: 'تم التنفيذ', cls: 'bg-[#DCFCE7] text-[#15803D]' },
  rejected: { label: 'تعذر التنفيذ', cls: 'bg-rose-50 text-rose-700' },
};

/**
 * "Store style" tab: the platform team designs the store like one the merchant likes, free for a
 * subscribed store (owner 2026-12-07). One open request at a time; its status and reply show here.
 */
export const StoreDesignOffer: React.FC = () => {
  const [again, setAgain] = useState(0);
  const sub = useLastSeen('subscription', fetchSubscription);
  const reqs = useLastSeen('design-requests', fetchDesignRequests, again);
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
        <DotsSpinner className="text-[#0F9D58]" />
      </div>
    );

  return (
    <div className="motion-stagger space-y-3">
      <Card icon={Palette} title="تصميم متجرك مثل متجر يعجبك" description="ضع رابط متجر يعجبك وصورًا منه، ويصمم فريق المنصة متجرك بالأسلوب نفسه دون أي تكلفة إضافية.">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-badge bg-[#EAF7F0] text-[#0B5E3B] text-xs font-medium">
          <Gift className="w-3.5 h-3.5" />
          مجانًا مع الاشتراك السنوي
        </span>
      </Card>

      {!subscribed && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-container border border-amber-200 bg-amber-50 text-amber-900 text-sm">
          <span className="flex items-start gap-2">
            <Info className="w-4 h-4 mt-0.5 shrink-0" />
            طلب تصميم المتجر متاح للمتاجر المشتركة فقط.
          </span>
          <button
            type="button"
            onClick={() => openPage('/settings/subscription')}
            className="motion-micro motion-press px-3 py-1.5 rounded-control bg-[#0F9D58] text-white hover:bg-[#0B5E3B] text-xs font-medium cursor-pointer"
          >
            اشترك الآن
          </button>
        </div>
      )}

      {list.length > 0 && (
        <Card icon={ClipboardList} title="طلباتك" description="حالة كل طلب ورد فريق المنصة عليه.">
          <div className="space-y-2">
            {list.map((r) => (
              <div key={r.id} className="p-3 rounded-container border border-[#C8C8C8] space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <a href={r.link} target="_blank" rel="noreferrer" dir="ltr" className="text-xs text-[#0B5E3B] hover:text-[#0F9D58] break-all">
                    {r.link}
                  </a>
                  <span className={cn('px-2 py-0.5 rounded-control text-[11px] font-medium', STATUS[r.status].cls)}>{STATUS[r.status].label}</span>
                </div>
                <p className="text-[11px] text-[#737373] tabular-nums">أُرسل في {formatCairoTime(r.createdAt)}</p>
                {r.reply && <p className="text-xs text-[#333333] bg-[#F4FBF7] rounded-control p-2">رد فريق المنصة: {r.reply}</p>}
              </div>
            ))}
          </div>
        </Card>
      )}

      {subscribed && open ? (
        <div role="status" className="flex items-start gap-2 p-3 rounded-container border border-[#D9F2E4] bg-[#F4FBF7] text-[#0B5E3B] text-sm">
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
                    <img src={src} alt={`لقطة ${i + 1}`} className="w-full h-full object-cover rounded-container border border-[#C8C8C8]" />
                    <button
                      type="button"
                      onClick={() => setShots((prev) => prev.filter((x) => x !== src))}
                      aria-label={`حذف اللقطة ${i + 1}`}
                      className="absolute -top-1.5 -left-1.5 w-6 h-6 rounded-full bg-white border border-[#A8A8A8] text-rose-600 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                {Array.from({ length: uploading }, (_, i) => (
                  <div key={`up-${i}`} className="w-24 h-24 rounded-container border border-[#C8C8C8] flex items-center justify-center">
                    <DotsSpinner className="text-[#0F9D58]" />
                  </div>
                ))}
                {shots.length + uploading < MAX_SHOTS && (
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    disabled={locked}
                    className="motion-micro w-24 h-24 rounded-container border border-dashed border-[#0F9D58] bg-[#EAF7F0]/40 hover:bg-[#EAF7F0] text-[#0B5E3B] flex flex-col items-center justify-center gap-1 text-xs font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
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
                className="motion-micro motion-press min-w-36 h-10 px-6 flex items-center justify-center bg-[#0F9D58] text-white hover:bg-[#0B5E3B] text-sm font-medium rounded-control cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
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
