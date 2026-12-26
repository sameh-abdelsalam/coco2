import React from 'react';
import { AlertCircle, Check, CheckCheck, Clock, FileText, ImageOff } from 'lucide-react';
import { cn } from 'cn';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { VoicePlayer } from '@/components/messages/VoicePlayer';
import type { ChatMessage } from '@/lib/api/inbox-api';
import { cairoFormat } from '@/lib/order-dates';

const timeFmt = cairoFormat({ hour: 'numeric', minute: '2-digit' });

/** WhatsApp's marks on a message the store sent. */
const STATUS: Partial<Record<ChatMessage['status'], { label: string; icon: React.ElementType; className?: string }>> = {
  queued: { label: 'جارٍ الإرسال', icon: Clock },
  sent: { label: 'أُرسلت', icon: Check },
  delivered: { label: 'وصلت', icon: CheckCheck },
  read: { label: 'قُرئت', icon: CheckCheck, className: 'text-sky-500' },
  failed: { label: 'لم تصل', icon: AlertCircle, className: 'text-rose-700' },
};

const MEDIA_NAMES: Record<string, string> = { image: 'صورة', video: 'فيديو', audio: 'رسالة صوتية', sticker: 'ملصق', document: 'ملف' };

/** The words of a message with its links pressable. */
const Words = ({ text }: { text: string }) =>
  text.split(/(https?:\/\/\S+)/).map((part, i) =>
    i % 2 ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer" dir="ltr" className="underline break-all">
        {part}
      </a>
    ) : (
      part
    ),
  );

/** One message as WhatsApp shows it: the store's on the left, the customer's on the right. */
export function ChatBubble({ message: m, onSized }: { message: ChatMessage; onSized: () => void }) {
  const out = m.direction === 'out';
  const status = out ? STATUS[m.status] : undefined;
  const Icon = status?.icon;
  return (
    <div className={cn('flex', out ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'max-w-[80%] min-w-0 rounded-control px-2.5 py-1.5 text-sm text-[var(--c-text)] border',
          out ? 'bg-[var(--c-brand-soft)] border-transparent' : 'bg-[var(--c-surface)] border-[var(--c-line)]',
        )}
      >
        <Media message={m} onSized={onSized} />
        {m.text && (
          <p dir="auto" className="whitespace-pre-wrap break-words leading-relaxed">
            <Words text={m.text} />
          </p>
        )}
        <span className="flex items-center justify-end gap-1 mt-0.5 text-[10px] text-[var(--c-muted)]">
          <span dir="ltr">{timeFmt.format(new Date(m.createdAt))}</span>
          {status && Icon && (
            <span role="img" aria-label={status.label} title={status.label}>
              <Icon className={cn('w-3.5 h-3.5', status.className)} />
            </span>
          )}
        </span>
        {m.status === 'failed' && <span className="block text-[11px] text-rose-700 mt-0.5">{m.error || 'لم تصل الرسالة.'}</span>}
      </div>
    </div>
  );
}

function Media({ message: m, onSized }: { message: ChatMessage; onSized: () => void }) {
  const name = MEDIA_NAMES[m.kind];
  const type = m.mediaType ?? '';
  if (m.mediaUrl && type.startsWith('image/'))
    return (
      <a href={m.mediaUrl} target="_blank" rel="noopener noreferrer" aria-label="فتح الصورة" className="block mb-1">
        <img src={m.mediaUrl} alt={name ?? 'صورة'} onLoad={onSized} className={cn('rounded-control object-contain', m.kind === 'sticker' ? 'w-28' : 'max-h-72 max-w-full')} />
      </a>
    );
  if (m.mediaUrl && type.startsWith('video/'))
    return <video src={m.mediaUrl} controls playsInline preload="metadata" onLoadedMetadata={onSized} className="rounded-control max-h-72 max-w-full mb-1" />;
  if (m.mediaUrl && type.startsWith('audio/')) return <VoicePlayer src={m.mediaUrl} />;
  if (m.mediaUrl)
    return (
      <a href={m.mediaUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 underline">
        <FileText className="w-4 h-4 shrink-0" />
        فتح الملف
      </a>
    );
  if (m.mediaPending)
    return (
      <span className="flex items-center gap-1.5 text-xs text-[var(--c-muted)]">
        <DotsSpinner />
        جارٍ تحميل {name ?? 'الملف'}
      </span>
    );
  if (name || !m.text)
    return (
      <span className="flex items-center gap-1.5 text-xs text-[var(--c-muted)]">
        <ImageOff className="w-4 h-4 shrink-0" />
        {name ? `${name}: تعذّر عرض الملف هنا` : 'رسالة من نوع لا يُعرض هنا'}
      </span>
    );
  return null;
}
