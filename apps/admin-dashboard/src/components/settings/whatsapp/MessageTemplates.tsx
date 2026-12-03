import { useRef, useState } from 'react';
import { BarChart3, RotateCcw } from 'lucide-react';
import { cn } from 'cn';
import { inputCls } from '@/components/common/form';
import { useCollection } from '@/lib/collection';
import { ordersStore } from '@/lib/orders-store';
import { DEFAULT_MESSAGES, PLACEHOLDERS, REPLY_POLL, renderMessage, templateOf, type MessageKey } from '@/lib/order-flow/messages';
import type { StoreSettings } from '@/lib/settings-store';
import type { FullOrder } from '@/types';

type Confirmation = StoreSettings['confirmation'];

/** The four messages, in the order the customer meets them. */
const MESSAGES: { key: MessageKey; title: string; hint: string; reply?: string }[] = [
  { key: 'message', title: 'رسالة التأكيد', hint: 'تُرسل مع كل طلب جديد، وبعدها تصويت يضغط فيه العميل على رده.' },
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

const storeBubble = 'max-w-[90%] px-3 py-2 text-xs leading-relaxed bg-white border border-[#D4D4D4] rounded-container rounded-tr-badge shadow-xs';
const customerBubble = 'px-3 py-2 text-xs font-bold bg-[#DCF8C6] text-[#000000] rounded-container rounded-tl-badge shadow-xs';

/** How the message looks on the customer's phone, filled with a real order (or the example). */
function Preview({ k, text, reply }: { k: MessageKey; text: string; reply?: string }) {
  return (
    <div className="rounded-container bg-[#ECE5DD] p-3 space-y-2 min-h-full">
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
      {k === 'message' && (
        <div className="flex justify-start">
          <div className={cn(storeBubble, 'w-64 space-y-1.5')}>
            <span className="flex items-center gap-1.5 font-bold">
              <BarChart3 className="w-3.5 h-3.5 text-[#000000]" />
              {REPLY_POLL.question}
            </span>
            {REPLY_POLL.options.map((o) => (
              <span key={o} className="flex items-center gap-2 py-1 border-t border-[#D4D4D4]">
                <span className="w-3.5 h-3.5 rounded-full border border-[#1ED760]" />
                {o}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Editor({
  k,
  title,
  hint,
  reply,
  value,
  onChange,
  storeName,
  order,
}: {
  title: string;
  hint: string;
  reply?: string;
  k: MessageKey;
  value: string | undefined;
  onChange: (v: string) => void;
  storeName: string;
  order: FullOrder;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const text = templateOf(value, k);
  const custom = Boolean(value?.trim());

  /** Puts a placeholder where the cursor is (starting from the default text when the field is empty). */
  const insert = (token: string) => {
    const el = ref.current;
    const base = text;
    const at = el && custom ? el.selectionStart : base.length;
    onChange(base.slice(0, at) + token + base.slice(at));
    requestAnimationFrame(() => el?.focus());
  };

  return (
    <div className="rounded-container border border-[#D4D4D4] bg-[#FFFFFF] p-3 space-y-2">
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className="block text-sm font-bold text-[#000000]">{title}</span>
          <span className="block text-xs text-[#000000] mt-0.5">{hint}</span>
        </div>
        {custom && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="motion-micro motion-press shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-control bg-white border border-[#1ED760] text-xs font-bold text-[#000000] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            النص الجاهز
          </button>
        )}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-stretch">
        <div className="space-y-2">
          <textarea
            ref={ref}
            value={text}
            onChange={(e) => onChange(e.target.value === DEFAULT_MESSAGES[k] ? '' : e.target.value)}
            rows={k === 'message' ? 14 : 5}
            className={cn(inputCls, 'h-auto py-2 resize-y leading-relaxed')}
          />
          <div className="flex flex-wrap gap-1.5">
            {PLACEHOLDERS.map((p) => (
              <button
                key={p.token}
                type="button"
                onClick={() => insert(p.token)}
                className="motion-micro motion-press px-2 py-0.5 rounded-badge bg-white border border-[#1ED760] text-[11px] font-bold text-[#000000] hover:text-[#000000] cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>
          <span className="block text-[11px] text-[#000000]">النص بين نجمتين يظهر عريضًا في واتساب، مثل *الإجمالي*.</span>
        </div>
        <Preview k={k} reply={reply} text={renderMessage(text, storeName, order)} />
      </div>
    </div>
  );
}

/**
 * Settings > تأكيد الطلبات: the confirmation request and the three answers, each editable with
 * insert buttons for the order's details and a live WhatsApp preview filled with the newest order.
 */
export function MessageTemplates({ c, set, storeName }: { c: Confirmation; set: (p: Partial<Confirmation>) => void; storeName: string }) {
  const [orders] = useCollection(ordersStore);
  const [order] = useState(() => orders[0] ?? SAMPLE);
  return (
    <div className="space-y-3">
      {MESSAGES.map((m) => (
        <Editor key={m.key} title={m.title} hint={m.hint} reply={m.reply} k={m.key} value={c[m.key]} onChange={(v) => set({ [m.key]: v })} storeName={storeName} order={order} />
      ))}
    </div>
  );
}
