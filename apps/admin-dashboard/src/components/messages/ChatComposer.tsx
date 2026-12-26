import { useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Mic, Package, SendHorizontal, Trash2, X } from 'lucide-react';
import { cn } from 'cn';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { SearchSelect } from '@/components/common/SearchSelect';
import { inputCls } from '@/components/common/form';
import { useIsMobile } from '@/hooks/use-mobile';
import { sendMedia, sendReply, type Conversation } from '@/lib/api/inbox-api';
import { chatImage } from '@/lib/api/uploads-api';
import { errorMessage } from '@/lib/api/client';
import { can } from '@/lib/api/session';
import { notify } from '@/lib/notify';
import { storeAddress, useStoreDomain } from '@/lib/api/domain-api';
import { useCollection } from '@/lib/collection';
import { productMessage } from '@/lib/product-message';
import { productsStore } from '@/lib/products-store';
import { settingsStore } from '@/lib/settings-store';
import { clock, toWav, useVoiceRecorder } from '@/lib/voice';

const MAX_REPLY = 1000;
const MAX_VIDEO = 16 * 1024 * 1024;

/** What was typed in a chat and not sent stays when its window closes. */
const drafts = new Map<string, string>();

const iconBtn =
  'motion-micro motion-press w-10 h-10 shrink-0 rounded-control flex items-center justify-center cursor-pointer text-[var(--c-text-2)] hover:bg-[var(--c-brand-soft)] disabled:opacity-50 disabled:cursor-default';
const mainBtn =
  'motion-micro motion-press w-10 h-10 shrink-0 rounded-control flex items-center justify-center cursor-pointer bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] disabled:opacity-50 disabled:cursor-default';

/**
 * The write box of a chat, as in WhatsApp: a box that grows with the words, a picture or a video, a
 * product's details, and one button that records while the box is empty and sends once it is not.
 */
export function ChatComposer({ conversation: c }: { conversation: Conversation }) {
  const [text, setTextState] = useState(() => drafts.get(c.id) ?? '');
  const [file, setFile] = useState<File>();
  const [picking, setPicking] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const voice = useVoiceRecorder();
  const box = useRef<HTMLTextAreaElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const phone = useIsMobile();
  // Who only answers chats cannot read the products (their purchase cost is among them).
  const seesProducts = ['catalog.view', 'catalog.manage', 'orders.edit'].some(can);
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    return () => void (closed.current = true);
  }, []);

  const setText = (next: string) => {
    if (next) drafts.set(c.id, next);
    else drafts.delete(c.id);
    setTextState(next);
    setError('');
  };
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [text, voice.seconds]);

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith('image/') && f.type !== 'video/mp4') return setError('اختر صورة، أو فيديو بصيغة MP4.');
    if (f.type === 'video/mp4' && f.size > MAX_VIDEO) return setError('الحد الأقصى لحجم الفيديو 16 ميجابايت.');
    setError('');
    setFile(f);
  };

  /** Runs one sending; a failure is said under the box and what was written stays. */
  const run = async (job: () => Promise<void>) => {
    if (sending) return;
    setSending(true);
    setError('');
    try {
      await job();
    } catch (e) {
      if (closed.current) notify.error('تعذّر إرسال الرسالة', { description: errorMessage(e) });
      else setError(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  const send = () =>
    run(async () => {
      const words = text.trim();
      let picked = file;
      // Off the box at once: a chat closed and opened again meanwhile never offers it a second time.
      setText('');
      setFile(undefined);
      try {
        if (picked) {
          const video = picked.type === 'video/mp4';
          // Only WhatsApp puts words under a picture; elsewhere they follow as their own message.
          const under = c.kind === 'whatsapp' ? words : '';
          await sendMedia(c.id, video ? 'video' : 'image', video ? picked : await chatImage(picked), under);
          picked = undefined;
          if (under) return;
        }
        if (words) await sendReply(c.id, words);
      } catch (e) {
        if (!drafts.has(c.id)) setText(words);
        setFile(picked);
        throw e;
      }
    });

  const sendVoice = () =>
    run(async () => {
      const recording = await voice.finish();
      if (recording) await sendMedia(c.id, 'audio', c.kind === 'whatsapp' ? recording : await toWav(recording));
      voice.clear();
    });

  const record = async () => setError((await voice.start()) ?? '');

  return (
    <div className="space-y-2">
      {picking && !sending && (
        <ProductPick
          room={MAX_REPLY - (text.trim() ? text.trim().length + 2 : 0)}
          onPick={(message) => {
            setPicking(false);
            if (!message) return setError('النص المكتوب طويل ولا يتسع لتفاصيل المنتج.');
            setText([text.trim(), message].filter(Boolean).join('\n\n'));
            box.current?.focus();
          }}
        />
      )}
      {file && <Picked file={file} onRemove={() => setFile(undefined)} disabled={sending} />}
      {voice.seconds !== null ? (
        <div className="flex items-center gap-2">
          <button type="button" onClick={voice.clear} disabled={sending} aria-label="حذف التسجيل" title="حذف التسجيل" className={cn(iconBtn, 'text-rose-700')}>
            <Trash2 className="w-5 h-5" />
          </button>
          <span role="status" className="flex-1 h-10 px-3 rounded-control border border-[var(--c-line)] bg-[var(--c-surface)] flex items-center gap-2 text-sm">
            <span className={cn('w-2.5 h-2.5 rounded-full bg-rose-600', voice.recording && 'animate-pulse')} />
            {voice.recording ? 'جارٍ التسجيل' : 'اكتمل التسجيل'}
            <span dir="ltr" className="tabular-nums mr-auto">
              {clock(voice.seconds)}
            </span>
          </span>
          <button type="button" onClick={() => void sendVoice()} disabled={sending} aria-label="إرسال التسجيل" title="إرسال التسجيل" className={mainBtn}>
            {sending ? <DotsSpinner /> : <SendHorizontal className="w-5 h-5 -scale-x-100" />}
          </button>
        </div>
      ) : (
        <div className="flex items-end gap-1.5">
          <button type="button" onClick={() => files.current?.click()} disabled={sending} aria-label="إرفاق صورة أو فيديو" title="إرفاق صورة أو فيديو" className={iconBtn}>
            <ImagePlus className="w-5 h-5" />
          </button>
          <input
            ref={files}
            type="file"
            accept="image/jpeg,image/png,image/webp,video/mp4"
            className="hidden"
            onChange={(e) => {
              pick(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          {seesProducts && (
            <button
              type="button"
              onClick={() => setPicking((p) => !p)}
              disabled={sending}
              aria-expanded={picking}
              aria-label="إضافة تفاصيل منتج"
              title="إضافة تفاصيل منتج"
              className={cn(iconBtn, picking && 'bg-[var(--c-brand-soft)] text-[var(--c-brand)]')}
            >
              <Package className="w-5 h-5" />
            </button>
          )}
          <textarea
            ref={box}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onPaste={(e) => {
              const pasted = [...e.clipboardData.files][0];
              if (!pasted) return;
              e.preventDefault();
              pick(pasted);
            }}
            onKeyDown={(e) => {
              // On a phone Enter starts a new line, as in WhatsApp.
              if (e.key !== 'Enter' || e.shiftKey || phone || e.nativeEvent.isComposing) return;
              e.preventDefault();
              if (text.trim() || file) void send();
            }}
            rows={1}
            readOnly={sending}
            maxLength={MAX_REPLY}
            placeholder="اكتب رسالة"
            aria-label="نص الرسالة"
            aria-invalid={!!error}
            className={cn(inputCls, 'flex-1 min-w-0 h-auto max-h-36 py-2 resize-none leading-relaxed')}
          />
          {text.trim() || file || sending ? (
            <button type="button" onClick={() => void send()} disabled={sending} aria-label="إرسال" title="إرسال" className={mainBtn}>
              {sending ? <DotsSpinner /> : <SendHorizontal className="w-5 h-5 -scale-x-100" />}
            </button>
          ) : (
            <button type="button" onClick={() => void record()} aria-label="تسجيل رسالة صوتية" title="تسجيل رسالة صوتية" className={mainBtn}>
              <Mic className="w-5 h-5" />
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}

/** The chosen picture or video before it goes. */
function Picked({ file, onRemove, disabled }: { file: File; onRemove: () => void; disabled: boolean }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const made = URL.createObjectURL(file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  return (
    <div className="flex items-center gap-2 p-2 rounded-control border border-[var(--c-line)] bg-[var(--c-surface)]">
      {url &&
        (file.type.startsWith('image/') ? (
          <img src={url} alt="" className="w-14 h-14 rounded-control object-cover" />
        ) : (
          <video src={url} muted preload="metadata" className="w-14 h-14 rounded-control object-cover" />
        ))}
      <span dir="auto" className="flex-1 min-w-0 truncate text-xs text-[var(--c-text-2)]">
        {file.name}
      </span>
      <button type="button" onClick={onRemove} disabled={disabled} aria-label="إزالة الملف" title="إزالة الملف" className={iconBtn}>
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

/** Finds a product and answers its details as a ready message, empty when they do not fit in `room`. */
function ProductPick({ room, onPick }: { room: number; onPick: (message: string) => void }) {
  const [products] = useCollection(productsStore);
  const [settings] = useCollection(settingsStore);
  const { domain } = useStoreDomain();
  const options = useMemo(() => products.map((p) => ({ value: p.id, label: p.name })), [products]);
  return (
    <SearchSelect
      value=""
      onChange={(id) => {
        const p = products.find((x) => x.id === id);
        if (p) onPick(productMessage(p, storeAddress(settings[0]?.store.link ?? '', domain), room));
      }}
      options={options}
      label="المنتج"
      placeholder="ابحث باسم المنتج لإضافة تفاصيله إلى الرسالة"
      empty="لا يوجد منتج بهذا الاسم."
    />
  );
}
