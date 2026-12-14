import React, { useState } from 'react';
import { META_AGE } from '@/lib/api/inbox-api';
import { BadgeCheck, MessageSquareCheck, Send, ShoppingCart, Truck, Wallet, type LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { Switch } from '@/components/ui/switch';
import { StatusNote } from '@/components/data-table';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { SectionActions } from '@/components/common/form';
import { TemplatesSummary } from './TemplatesSummary';
import { fetchWATemplates, submitWATemplate, type WATemplate } from '@/lib/api/whatsapp-api';
import { useLastSeen } from '@/lib/last-seen';
import { useMetaPrices } from '@/lib/meta-prices';
import { formatMoney } from '@/lib/money';
import { reportFailure } from '@/lib/api/records';
import { notify } from '@/lib/notify';
import type { SectionOf } from '@/lib/section-save';
import type { WAMessages } from '@/lib/settings-store';

const primaryBtn =
  'motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-[var(--c-brand)] hover:bg-[var(--c-brand-hover)] text-[var(--c-on-brand)] text-xs font-bold cursor-pointer disabled:opacity-50';

/** Messages the merchant may turn off (orders.SwitchableMessages); the others follow the order. */
const SWITCHABLE = new Set(['order_confirmed', 'payment_received', 'order_cancelled', 'order_shipped', 'order_delivered']);

const REVIEW: Record<WATemplate['status'], { tone: 'success' | 'waiting' | 'danger'; text: string }> = {
  APPROVED: { tone: 'success', text: 'معتمدة من Meta' },
  PENDING: { tone: 'waiting', text: 'تنتظر موافقة Meta' },
  MISSING: { tone: 'waiting', text: 'لم تصل إلى Meta بعد' },
  REJECTED: { tone: 'danger', text: 'رفضتها Meta، ويمكن كتابتها بأسلوب آخر' },
  PAUSED: { tone: 'danger', text: 'أوقفتها Meta بسبب تقييم العملاء' },
  '': { tone: 'waiting', text: 'تُعتمد بعد ربط الرقم' },
};

type GroupId = 'confirm' | 'payment' | 'status' | 'carts';

/** One card per part of the order (owner, 2026-12-10); a message the list does not name falls in «حالة الطلب». */
const GROUPS: { id: GroupId; icon: LucideIcon; title: string; description: string }[] = [
  { id: 'confirm', icon: MessageSquareCheck, title: 'قوالب تأكيد الطلب', description: 'طلب التأكيد من العميل وتذكيره إذا لم يرد.' },
  { id: 'payment', icon: Wallet, title: 'قوالب الدفع المقدم', description: 'تذكير العميل بدفع الطلب المدفوع مقدمًا.' },
  { id: 'status', icon: Truck, title: 'قوالب حالة الطلب', description: 'إبلاغ العميل بكل تغير في طلبه، ويمكن إيقاف أي رسالة منها.' },
  { id: 'carts', icon: ShoppingCart, title: 'قوالب السلات المتروكة', description: 'تذكير العميل الذي ترك منتجات في السلة دون إكمال الطلب.' },
];

const CONFIRM = new Set(['order_confirm', 'order_confirm_pay']);
const groupOf = (key: string): GroupId =>
  key.startsWith('cart_') ? 'carts' : key.startsWith('payment_reminder') ? 'payment' : CONFIRM.has(key) || key.startsWith('confirm_') ? 'confirm' : 'status';

const boxCls = 'p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]';

/** What the customer gets now: the custom template once approved, else the base one once approved. */
function sendingNow(t: WATemplate, stopped: boolean): string {
  if (stopped) return 'لا شيء، الرسالة متوقفة';
  if (t.own?.status === 'APPROVED') return 'القالب المخصص';
  return t.status === 'APPROVED' ? 'القالب الأساسي' : 'لا شيء حتى توافق Meta';
}

/** One line on Meta's review of the card's messages, so a refused one is seen without scrolling. */
const ReviewSummary: React.FC<{ templates: WATemplate[]; connected: boolean }> = ({ templates, connected }) => {
  if (!connected) return <StatusNote tone="waiting" text="تُرسل الرسائل إلى Meta للمراجعة بعد اختيار رقم التأكيد." />;
  const count = (...s: WATemplate['status'][]) => templates.filter((t) => s.includes(t.status)).length;
  const stopped = count('REJECTED', 'PAUSED');
  const approved = count('APPROVED');
  if (stopped) return <StatusNote tone="danger" text={`${stopped} من ${templates.length} رسائل رفضتها Meta أو أوقفتها ولن تُرسل، وسبب كل منها تحتها.`} />;
  if (approved === templates.length) return <StatusNote tone="success" text="كل رسائل هذا القسم معتمدة من Meta." />;
  return <StatusNote tone="waiting" text={`معتمدة ${approved} من ${templates.length}، والباقي ينتظر موافقة Meta.`} />;
};

// WhatsApp's bold marks (*) are for the customer's phone; the merchant reads the plain words.
const plain = (text: string) => text.replaceAll('*', '');

type TileProps = {
  t: WATemplate;
  connected: boolean;
  off: Set<string>;
  toggle: (key: string, on: boolean) => void;
  sending: string;
  submit: (t: WATemplate) => void;
};

/** One message: its text and buttons, Meta's review, what is sent now, and its custom template. */
const PILL = { success: 'bg-[var(--c-brand-soft)] text-[var(--c-brand)]', waiting: 'bg-amber-50 text-amber-800', danger: 'bg-rose-50 text-rose-700' } as const;
const CATEGORY: Record<string, string> = { UTILITY: 'خدمية', MARKETING: 'تسويقية' };

const TemplateTile: React.FC<TileProps> = ({ t, connected, off, toggle, sending, submit }) => {
  const review = REVIEW[t.status] ?? REVIEW[''];
  const price = useMetaPrices()?.prices.find((p) => p.category === t.category);
  return (
    <div className="h-full flex flex-col rounded-container border border-[var(--c-line)] bg-[var(--c-surface)] overflow-hidden min-w-0">
      <div className="flex items-start justify-between gap-2 p-3">
        <div className="min-w-0">
          <h3 className="text-sm font-medium text-[var(--c-text)]">{t.title}</h3>
          {CATEGORY[t.category] && <p className="text-[11px] text-[var(--c-muted)]">رسالة {CATEGORY[t.category]}</p>}
        </div>
        {SWITCHABLE.has(t.key) && <Switch checked={!off.has(t.key)} onChange={(v) => toggle(t.key, v)} label={`إرسال ${t.title}`} hideLabel />}
      </div>
      <div className="flex flex-wrap gap-1.5 px-3 pb-3 text-[11px]">
        <span className={cn('inline-flex items-center gap-1 rounded-badge px-2 py-0.5', PILL[review.tone])}>
          <BadgeCheck className="w-3 h-3" />
          {review.text}
        </span>
        <span className="inline-flex items-center gap-1 rounded-badge bg-[var(--c-brand-soft)] px-2 py-0.5 text-[var(--c-brand)]">
          <Send className="w-3 h-3" />
          يُرسل الآن: {sendingNow(t, off.has(t.key))}
        </span>
      </div>
      {t.reason && (
        <div className="px-3 pb-3">
          <StatusNote tone="danger" text={`السبب: ${t.reason}`} />
        </div>
      )}
      {/* The message as the customer sees it in WhatsApp: a bubble on the chat background, its reply buttons under it; a border shows their corners on the dark look. */}
      <div className="flex-1 bg-[var(--c-wa-bg)] p-3">
        <div className="max-w-[92%] space-y-1">
          <div className="rounded-container border border-[var(--c-line-strong)] bg-[var(--c-surface)] px-2.5 py-2 text-xs leading-relaxed text-[var(--c-text)]">
            <p className="whitespace-pre-line">{plain(t.preview)}</p>
          </div>
          {t.buttons.map((b) => (
            <span key={b} className="block rounded-container border border-[var(--c-line-strong)] bg-[var(--c-surface)] px-2 py-1.5 text-center text-xs text-[var(--c-wa-link)]">
              {b}
            </span>
          ))}
        </div>
      </div>
      {connected && (t.status === 'MISSING' || t.own?.status === 'MISSING') && (
        <div className="px-3 pt-3">
          <button type="button" className={primaryBtn} disabled={!!sending} onClick={() => submit(t)}>
            إرسال إلى Meta للمراجعة
          </button>
        </div>
      )}
      {price && (
        <div className="flex items-center justify-between gap-2 border-t border-[var(--c-line)] p-3 text-[11px]">
          <span className="text-[var(--c-text-2)]">سعر الرسالة لدى Meta</span>
          <span className="flex flex-wrap gap-1.5">
            {price.egp > 0 && <span className="rounded-badge bg-[var(--c-brand)] px-2 py-0.5 text-[var(--c-on-brand)]">{formatMoney(price.egp)}</span>}
            <span className="rounded-badge bg-[var(--c-brand-soft)] px-2 py-0.5 text-[var(--c-brand)]">{price.usd} دولار</span>
          </span>
        </div>
      )}
    </div>
  );
};

type Props = { m: WAMessages; set: (p: Partial<WAMessages>) => void; section: SectionOf<WAMessages> };

/**
 * Every message the customer gets, one card per part of the order: its text, Meta's review, and
 * on/off for the optional ones (only in «حالة الطلب», which saves them). The carts card holds the
 * free-text choice, which concerns its marketing messages and the codes.
 */
export const WATemplatesCards: React.FC<Props> = ({ m, set, section }) => {
  const [again, setAgain] = useState(0);
  const [sending, setSending] = useState('');
  const seen = useLastSeen('wa-templates', () => fetchWATemplates(), { areas: ['meta'], again, maxAge: META_AGE });
  const state = seen.data;
  const off = new Set(m.off ?? []);
  const toggle = (key: string, on: boolean) => set({ off: on ? [...off].filter((k) => k !== key) : [...off, key] });
  const changed = () => setAgain((n) => n + 1);
  // Every message is sent to Meta by itself once the number is chosen; this is for one that did not arrive.
  const submit = (t: WATemplate) => {
    setSending(t.key);
    void submitWATemplate(t.key).then((error) => {
      setSending('');
      if (error) return reportFailure(error);
      notify.success(`أُرسلت «${t.title}» إلى Meta للمراجعة`);
      changed();
    });
  };
  if (!state)
    return seen.error ? (
      <div className="space-y-2">
        <p className="text-xs text-rose-700">تعذّرت قراءة رسائل واتساب. {seen.error}</p>
        <button type="button" onClick={changed} className="motion-micro text-xs font-bold text-[var(--c-brand)] cursor-pointer">
          حاول مرة أخرى
        </button>
      </div>
    ) : (
      <div className="flex justify-center py-6">
        <DotsSpinner />
      </div>
    );
  return (
    <>
      {state.connected && (
        <TemplatesSummary groups={GROUPS.map((g) => ({ title: g.title, list: state.templates.filter((t) => groupOf(t.key) === g.id) })).filter((g) => g.list.length)} />
      )}
      {GROUPS.map((g) => {
        const list = state.templates.filter((t) => groupOf(t.key) === g.id);
        if (!list.length) return null;
        return (
          <Card key={g.id} icon={g.icon} title={g.title} description={g.description}>
            {g.id === 'carts' && (
              <Switch
                checked={m.freeText ?? true}
                onChange={(v) => set({ freeText: v })}
                label="إرسال رسائل التسويق نصًا مجانيًا داخل 24 ساعة"
                description="إذا راسل العميل المتجر خلال آخر 24 ساعة، تُرسل رسائل السلة والأكواد نصًا عاديًا بنفس الكلام دون تكلفة رسالة تسويق."
                className={boxCls}
              />
            )}
            <ReviewSummary templates={list} connected={state.connected} />
            <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3 items-stretch">
              {list.map((t) => (
                <TemplateTile key={t.key} t={t} connected={state.connected} off={off} toggle={toggle} sending={sending} submit={submit} />
              ))}
            </div>
            {g.id === 'status' && <SectionActions saveLabel="حفظ رسائل حالة الطلب" section={section('messages', ['off'])} />}
            {g.id === 'carts' && <SectionActions saveLabel="حفظ" section={section('freeText', ['freeText'])} />}
          </Card>
        );
      })}
    </>
  );
};
