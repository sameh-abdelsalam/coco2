import { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, Plus, Sparkles, Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Field, inputCls } from '@/components/common/form';
import { CopyField } from '@/components/common/CopyField';
import { ConfirmDialog, DetailsTable } from '@/components/data-table';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { ApiError, API_URL, api, errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';

interface AiTool {
  id: string;
  name: string;
  tokenEnd: string;
  token?: string;
  createdAt: string;
  lastUsedAt?: string;
}

const timeFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** The MCP server's address as the AI tool sees it (absolute, on the platform's domain). */
const mcpUrl = () => new URL(`${API_URL}/mcp`, window.location.origin).href.replace('://dashboard.', '://');

/** The public guide every AI model can read (services/api internal/mcp docs.go). */
/** The AI guide page on the intro site (cocoorders.com/ai). */
export const docsUrl = () => `${window.location.origin.replace('://dashboard.', '://')}/ai`;
/** The same guide as plain text, for a programming tool to read (a web page drawn by a script shows it nothing). */
const guideTextUrl = () => new URL(`${API_URL}/ai/llms.txt`, window.location.origin).href.replace('://dashboard.', '://');

/**
 * Connect the merchant's own AI tool (ChatGPT, Claude, Gemini...) to the store through the CoCo Orders MCP
 * server (storefront plan S3c, owner 2026-11-29). The tool can change only the store's look: it
 * reads the products and categories but has no tool for prices, stock, orders, customers or money.
 * Part of the yearly subscription (owner 2026-12-07): without one, no new tool can be connected.
 */
export function AiToolsCard({ subscribed }: { subscribed: boolean }) {
  const [list, setList] = useState<AiTool[] | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<AiTool | null>(null);
  const [removing, setRemoving] = useState<AiTool | null>(null);
  const [loadFailed, setLoadFailed] = useState('');
  const savingRef = useRef(false);

  const reload = useCallback(async () => {
    try {
      const res = await api<{ data: AiTool[] }>('GET', '/admin/ai-tools');
      setList(res.data);
      setLoadFailed('');
    } catch (e) {
      setLoadFailed(errorMessage(e));
    }
  }, []);
  useEffect(() => void reload(), [reload]);

  const add = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError('');
    try {
      const res = await api<{ data: AiTool }>('POST', '/admin/ai-tools', { name: name.trim() });
      setCreated(res.data);
      setName('');
      notify.success(`تم إنشاء رمز ربط ${res.data.name}`, { description: 'انسخه الآن، فلن يظهر مرة أخرى.' });
      await reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.fields.name || e.message : errorMessage(e));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Card
      icon={Sparkles}
      title="صمّم متجرك وصفحات الهبوط بأداة الذكاء الاصطناعي التي تستخدمها"
      description="ربط واحد يبني تصميم المتجر كله من البداية، ويضيف الصفحات وصفحات الهبوط ويعدّلها. اطلب بكلامك العادي: «اعمل المتجر أسود في ذهبي» أو «أضف صفحة من نحن». الأداة تغيّر الشكل والصفحات فقط، ولا تستطيع تغيير الأسعار أو المخزون أو الطلبات أو العملاء."
    >
      <p className="text-xs text-[#333333]">أنشئ رمز ربط أولًا، ثم اختر الطريقة التي تناسب الأداة التي تستخدمها. الطريقتان تعطيان الأداة الصلاحيات نفسها.</p>
      <div className="space-y-3">
        <div className="rounded-container border border-[#C8C8C8] p-3 space-y-2 text-xs text-[#333333]">
          <p className="font-medium">تطبيق ChatGPT أو Claude أو Gemini</p>
          <p className="text-[#555555]">
            من إعدادات التطبيق أضف رابط ربط جديدًا (MCP) بالعنوان التالي، واختر المصادقة بالرمز (Bearer) والصق الرمز. بعدها اطلب ما تريده بكلامك العادي.
          </p>
          <CopyField value={mcpUrl()} label="عنوان الربط" />
        </div>
        <div className="rounded-container border border-[#C8C8C8] p-3 space-y-2 text-xs text-[#333333]">
          <p className="font-medium">برامج المبرمجين (Claude Code وCursor وCodex وغيرها)</p>
          <p className="text-[#555555]">أعطِ البرنامج رابط الدليل والرمز، فيقرأ الدليل ويعمل على متجرك مباشرة.</p>
          <CopyField value={guideTextUrl()} label="رابط الدليل" />
        </div>
      </div>
      <p className="text-xs text-[#555555]">
        بعد كل تعديل تعطيك الأداة رابط معاينة، ولا يرى العملاء شيئًا حتى توافق على النشر. وإذا ظهرت مشكلة في التصميم المنشور، يعود المتجر كله إلى تصميمه الأصلي تلقائيًا.
      </p>
      <a
        href={docsUrl()}
        target="_blank"
        rel="noopener noreferrer"
        className="motion-micro motion-press inline-flex items-center gap-1.5 h-10 px-3 rounded-control text-xs border border-[#C8C8C8] text-[#333333] hover:border-[#A8A8A8]"
      >
        <ExternalLink className="w-3.5 h-3.5" />
        فتح الدليل
      </a>
      {created?.token && (
        <div className="rounded-container border border-amber-300 bg-amber-50 p-3 space-y-2 text-xs text-amber-900">
          <p>رمز ربط {created.name}. انسخه الآن، فلن يظهر مرة أخرى. من يملك الرمز يستطيع تغيير شكل متجرك فقط.</p>
          <CopyField value={created.token} label="رمز الربط" />
          <button type="button" onClick={() => setCreated(null)} className="motion-micro text-xs font-bold text-[#0B5E3B] cursor-pointer">
            تم النسخ، إخفاء الرمز
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <Field label="اسم الأداة" error={error} className="max-w-xs flex-1">
          <input value={name} onChange={(e) => (setName(e.target.value), setError(''))} maxLength={60} placeholder="مثل: ChatGPT" disabled={!subscribed} className={inputCls} />
        </Field>
        <button
          type="button"
          onClick={() => void add()}
          disabled={!subscribed || saving || !name.trim() || !!created?.token}
          className="motion-micro motion-press inline-flex items-center gap-1.5 h-10 px-3 rounded-control text-xs bg-[#0F9D58] text-white hover:bg-[#0B5E3B] cursor-pointer disabled:opacity-50"
        >
          {saving ? <DotsSpinner /> : <Plus className="w-3.5 h-3.5" />}
          إنشاء رمز ربط
        </button>
      </div>
      {list === null && loadFailed ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs text-rose-700">تعذّر تحميل الأدوات المربوطة. {loadFailed}</p>
          <button type="button" onClick={() => void reload()} className="motion-micro text-xs font-bold text-[#0B5E3B] cursor-pointer">
            حاول مرة أخرى
          </button>
        </div>
      ) : list === null ? (
        <div className="flex justify-center py-3">
          <DotsSpinner />
        </div>
      ) : list.length > 0 ? (
        <DetailsTable
          headers={['الأداة', 'الرمز', 'آخر استخدام', 'إلغاء الربط']}
          rows={list.map((t) => [
            t.name,
            <span dir="ltr" className="font-mono">
              ...{t.tokenEnd}
            </span>,
            t.lastUsedAt ? timeFmt.format(new Date(t.lastUsedAt)) : 'لم تُستخدم بعد',
            <button
              type="button"
              onClick={() => setRemoving(t)}
              aria-label={`إلغاء ربط ${t.name}`}
              className="motion-micro p-1.5 rounded-icon bg-white text-rose-700 border border-rose-300 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>,
          ])}
        />
      ) : null}
      <ConfirmDialog
        open={removing !== null}
        destructive
        title={`إلغاء ربط ${removing?.name ?? ''}`}
        description="يتوقف رمز الربط فورًا، ولن تستطيع الأداة تعديل متجرك حتى تربطها من جديد."
        confirmLabel="إلغاء الربط"
        doneMessage={false}
        onConfirm={() => {
          const t = removing;
          setRemoving(null);
          // Reported done only once the server has removed it.
          if (t)
            void api('DELETE', `/admin/ai-tools/${t.id}`).then(
              () => (notify.success('تم إلغاء الربط'), reload()),
              (e) => notify.error('تعذّر إلغاء الربط', { description: errorMessage(e) }),
            );
        }}
        onCancel={() => setRemoving(null)}
      />
    </Card>
  );
}
