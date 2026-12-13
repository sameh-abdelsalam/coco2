import { useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { cn } from 'cn';
import { useCollection } from '@/lib/collection';
import { ordersStore } from '@/lib/orders-store';
import { DEFAULT_MESSAGES, OFFICIAL_REQUEST, REPLY_POLL, renderMessage, type MessageKey } from '@/lib/order-flow/messages';
import type { FullOrder } from '@/types';

/** The four messages, in the order the customer meets them. */
const MESSAGES: { key: MessageKey; title: string; hint: string; reply?: string }[] = [
  { key: 'message', title: 'رسالة التأكيد', hint: 'تُرسل مع كل طلب جديد، وبعدها تصويت يختار فيه العميل رده.' },
  { key: 'replyConfirmed', title: 'بعد التأكيد', hint: 'تُرسل عندما يختار العميل تأكيد الطلب ويتأكد فعلًا.', reply: '1' },
  { key: 'replyChange', title: 'بعد طلب التعديل', hint: 'تُرسل عندما يطلب العميل تعديل الطلب، ويظهر الطلب عندك في «يحتاج إجراء».', reply: '2' },
  { key: 'replyCancelled', title: 'بعد الإلغاء', hint: 'تُرسل عندما يختار العميل إلغاء الطلب ويُلغى فعلًا.', reply: '3' },
];

/** An order to fill the preview with: the newest one, or this example while the store has no orders yet. */
const SAMPLE: FullOrder = {
  id: 'preview',
  orderNumber: 'OR-10452',
  customerName: 'أحمد علي',
  customerPhone: '01012345678',
  customerGovernorate: 'القاهرة',
  customerArea: 'مدينة نصر',
  items: [
    { name: 'قميص كتان', variant: 'أبيض / L', quantity: 1, unitPrice: 590 },
    { name: 'حذاء جلد', variant: 'بني / 42', quantity: 1, unitPrice: 640 },
  ],
  shippingFee: 60,
  total: 1290,
} as FullOrder;

/** WhatsApp text: *bold* parts in bold, line breaks kept. */
function WaText({ text }: { text: string }) {
  const parts = text.split(/(\*[^*\n]+\*)/g);
  return (
    <span className="whitespace-pre-line">
      {parts.map((p, i) => (p.length > 2 && p.startsWith('*') && p.endsWith('*') ? <b key={i}>{p.slice(1, -1)}</b> : <span key={i}>{p}</span>))}
    </span>
  );
}

const storeBubble = 'max-w-[90%] px-3 py-2 text-xs leading-relaxed bg-[var(--c-surface)] border border-[var(--c-line)] rounded-container rounded-tr-badge shadow-xs';
const customerBubble = 'px-3 py-2 text-xs font-bold bg-[var(--c-wa-out)] text-[var(--c-text)] rounded-container rounded-tl-badge shadow-xs';

/** How the message looks on the customer's phone, filled with a real order (or the example). */
function Preview({ k, text, reply, official }: { k: MessageKey; text: string; reply?: string; official: boolean }) {
  return (
    <div className="rounded-container bg-[var(--c-wa-bg)] p-3 space-y-2 min-h-full">
      {reply && (
        <div className="flex justify-end">
          <span className={customerBubble}>{REPLY_POLL.options[Number(reply) - 1]}</span>
        </div>
      )}
      <div className="flex justify-start">
        <span className={storeBubble}>
          <WaText text={text} />
        </span>
      </div>
      {k === 'message' && official && (
        <div className="flex flex-col items-start gap-1 w-64">
          {REPLY_POLL.options.map((o) => (
            <span key={o} className={cn(storeBubble, 'w-full text-center font-bold text-[var(--c-brand)]')}>
              {o}
            </span>
          ))}
        </div>
      )}
      {k === 'message' && !official && (
        <div className="flex justify-start">
          <div className={cn(storeBubble, 'w-64 space-y-1.5')}>
            <span className="flex items-center gap-1.5 font-bold">
              <BarChart3 className="w-3.5 h-3.5 text-[var(--c-brand)]" />
              {REPLY_POLL.question}
            </span>
            {REPLY_POLL.options.map((o) => (
              <span key={o} className="flex items-center gap-2 py-1 border-t border-[var(--c-line)]">
                <span className="w-3.5 h-3.5 rounded-full border border-[var(--c-line-strong)]" />
                {o}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** One fixed message: what it is for, and how it looks on the customer's phone. */
function Example({ k, title, hint, reply, text, official }: { k: MessageKey; title: string; hint: string; reply?: string; text: string; official: boolean }) {
  return (
    <div className="rounded-container border border-[var(--c-line)] bg-[var(--c-surface-2)] p-3 grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
      <div>
        <span className="block text-sm font-bold text-[var(--c-text)]">{title}</span>
        <span className="block text-xs text-[var(--c-text-2)] mt-0.5">{hint}</span>
      </div>
      <Preview k={k} reply={reply} text={text} official={official} />
    </div>
  );
}

/**
 * The confirmation request and the three answers as fixed examples (owner 2026-12-06: not editable),
 * filled with the newest order, in the shape the chosen way sends them.
 */
export function MessageTemplates({ storeName, official }: { storeName: string; official: boolean }) {
  const [orders] = useCollection(ordersStore);
  const [order] = useState(() => orders[0] ?? SAMPLE);
  return (
    <div className="space-y-3">
      <span className="block text-xs text-[var(--c-text-2)]">الرسائل ثابتة ولا تُعدّل، وهذه أمثلة بشكلها كما تصل للعميل.</span>
      {MESSAGES.map((m) => (
        <Example
          key={m.key}
          k={m.key}
          title={m.title}
          hint={official && m.key === 'message' ? 'تُرسل مع كل طلب جديد بقالب معتمد من Meta، وفيها ثلاثة أزرار يضغط العميل أحدها.' : m.hint}
          reply={m.reply}
          official={official}
          text={renderMessage(official && m.key === 'message' ? OFFICIAL_REQUEST : DEFAULT_MESSAGES[m.key], storeName, order)}
        />
      ))}
    </div>
  );
}
