import React, { useRef, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Collapse } from '@/components/ui/collapse';
import { StatusNote } from '@/components/data-table';
import { ConfirmDialog } from '@/components/data-table/dialogs';
import { FieldError, chipCls, textareaCls } from '@/components/common/form';
import { deleteOwnWATemplate, saveOwnWATemplate, type WATemplate } from '@/lib/api/whatsapp-api';
import { reportFailure } from '@/lib/api/records';
import { notify } from '@/lib/notify';

/** The values a message can carry, in the merchant's words (slots of metachannels/templates.go). */
const SLOT_LABELS: Record<string, string> = {
  name: 'اسم العميل',
  store: 'اسم المتجر',
  order: 'رقم الطلب',
  items: 'قائمة المنتجات',
  shipping: 'الشحن',
  total: 'الإجمالي',
  address: 'العنوان',
  due: 'المطلوب الآن',
  paid: 'المبلغ الواصل',
  rest: 'الباقي عند الاستلام',
  deadline: 'آخر موعد',
  carrier: 'شركة الشحن',
  tracking: 'رقم الشحنة',
  discount: 'قيمة الخصم',
  code: 'كود الخصم',
};

export const OWN_REVIEW: Record<WATemplate['status'], { tone: 'success' | 'waiting' | 'danger'; text: string }> = {
  APPROVED: { tone: 'success', text: 'رسالتك معتمدة من Meta' },
  PENDING: { tone: 'waiting', text: 'رسالتك تنتظر موافقة Meta، ويُرسل النص الثابت حتى توافق' },
  MISSING: { tone: 'waiting', text: 'رسالتك لم تُرسل إلى Meta للمراجعة بعد' },
  REJECTED: { tone: 'danger', text: 'رفضت Meta رسالتك، ويُرسل النص الثابت' },
  PAUSED: { tone: 'danger', text: 'أوقفت Meta رسالتك بسبب تقييم العملاء، ويُرسل النص الثابت' },
  '': { tone: 'waiting', text: 'تُعتمد بعد ربط الرقم' },
};

const actionBtn =
  'motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control border border-[#C8C8C8] bg-white text-xs font-bold text-[#333333] cursor-pointer disabled:opacity-50';
const primaryBtn =
  'motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-[#0F9D58] hover:bg-[#0B5E3B] text-white text-xs font-bold cursor-pointer disabled:opacity-50';

type Props = {
  t: WATemplate;
  connected: boolean;
  title: string;
  chosen: boolean;
  onChoose: (on: boolean) => void;
  onChanged: () => void;
};

/** The merchant's own wording of one message: write it, send it to Meta, choose it, or delete it. */
export const OwnWording: React.FC<Props> = ({ t, connected, title, chosen, onChoose, onChanged }) => {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);

  const edit = () => {
    setBody(t.own?.body ?? '');
    setError(undefined);
    setOpen(true);
  };
  // Puts a value where the cursor is, and keeps the cursor after it.
  const insert = (slot: string) => {
    const el = area.current;
    const token = `{${slot}}`;
    const at = el ? el.selectionStart : body.length;
    const end = el ? el.selectionEnd : body.length;
    const next = body.slice(0, at) + token + body.slice(end);
    setBody(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + token.length, at + token.length);
    });
  };
  const send = () => {
    setBusy(true);
    void saveOwnWATemplate(t.key, body).then((e) => {
      setBusy(false);
      if (e) return setError(e);
      setOpen(false);
      notify.success('أُرسلت رسالتك إلى Meta للمراجعة');
      onChanged();
    });
  };
  const remove = () => {
    setDeleting(false);
    void deleteOwnWATemplate(t.key).then((e) => {
      if (e) return reportFailure(e);
      onChanged();
    });
  };

  return (
    <div className="space-y-2">
      {t.own && (
        <div className="rounded-container border border-[#C8C8C8] p-2 space-y-2">
          <StatusNote tone={OWN_REVIEW[t.own.status].tone} text={OWN_REVIEW[t.own.status].text + (t.own.reason ? `. السبب: ${t.own.reason}` : '')} />
          <p className="whitespace-pre-line text-xs leading-relaxed text-[#333333] bg-[#F4FBF7] rounded-container p-2">{t.own.preview}</p>
          <Switch checked={chosen} onChange={onChoose} label="إرسال رسالتك بدل النص الثابت" description="تُرسل رسالتك بعد موافقة Meta عليها، وحتى ذلك يُرسل النص الثابت." />
        </div>
      )}
      {connected && !open && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={actionBtn} onClick={edit}>
            <Pencil className="size-3.5" />
            {t.own ? 'تعديل رسالتك' : 'كتابة الرسالة بأسلوبك'}
          </button>
          {t.own && (
            <button type="button" className={actionBtn} onClick={() => setDeleting(true)}>
              <Trash2 className="size-3.5" />
              حذف رسالتك
            </button>
          )}
        </div>
      )}
      <Collapse open={open} innerClassName="space-y-2">
        <p className="text-[11px] text-[#737373]">
          اضغط على قيمة لإضافتها مكان المؤشر. الأزرار تبقى كما هي، ولا يبدأ النص بقيمة ولا ينتهي بها. أي تعديل يُرسل إلى Meta للمراجعة من جديد.
        </p>
        <div className="flex flex-wrap gap-1.5">
          {t.slots.map((s) => (
            <button key={s} type="button" className={chipCls(false)} onClick={() => insert(s)}>
              {SLOT_LABELS[s] ?? s}
            </button>
          ))}
        </div>
        <textarea ref={area} dir="rtl" rows={7} className={textareaCls} value={body} onChange={(e) => setBody(e.target.value)} aria-label={`نص ${title}`} />
        <FieldError message={error} />
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primaryBtn} disabled={busy || !body.trim()} onClick={send}>
            إرسال إلى Meta للمراجعة
          </button>
          <button type="button" className={actionBtn} disabled={busy} onClick={() => setOpen(false)}>
            إلغاء
          </button>
        </div>
      </Collapse>
      <ConfirmDialog
        open={deleting}
        title="حذف رسالتك"
        description={`تعود «${title}» إلى النص الثابت، وتُحذف رسالتك من Meta.`}
        confirmLabel="حذف رسالتك"
        destructive
        onConfirm={remove}
        onCancel={() => setDeleting(false)}
      />
    </div>
  );
};
