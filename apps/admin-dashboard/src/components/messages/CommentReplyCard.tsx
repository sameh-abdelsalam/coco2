import { useEffect, useState } from 'react';
import { META_AGE } from '@/lib/api/inbox-api';
import { MessageSquareReply } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Collapse } from '@/components/ui/collapse';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { Field, FormActions, inputCls, textareaCls, type FieldErrors } from '@/components/common/form';
import { SettingFacts } from '@/components/common/SettingsSteps';
import { NeedsConnection } from '@/components/common/NeedsConnection';
import { fetchChannels, fetchCommentRule, saveCommentRule, type CommentRule } from '@/lib/api/inbox-api';
import { ApiError, errorMessage } from '@/lib/api/client';
import { useLastSeen } from '@/lib/last-seen';
import { notify } from '@/lib/notify';

const EMPTY: CommentRule = { enabled: false, words: '', publicText: '', privateText: '' };

/**
 * Owner 2026-12-05: comments are never shown in CoCo and never answered by hand; the store only
 * sets this rule, and every new comment on a connected page or Instagram account is answered by it.
 */
export function CommentReplyCard() {
  const { data, error } = useLastSeen('meta-comment-reply', fetchCommentRule, { areas: ['meta'], maxAge: META_AGE });
  const { data: channels } = useLastSeen('meta-channels', fetchChannels, { areas: ['meta'], maxAge: META_AGE });
  // Unknown while loading: not locked yet (no flash of the lock on every visit).
  const social = !channels || channels.some((c) => c.kind !== 'whatsapp');
  const [form, setForm] = useState<CommentRule>(EMPTY);
  const [saved, setSaved] = useState<CommentRule>(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data) {
      // A live re-read never wipes typing in progress; cancelling returns to the newest saved rule.
      setForm((f) => (JSON.stringify(f) === JSON.stringify(saved) ? data : f));
      setSaved(data);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const set = (patch: Partial<CommentRule>) => setForm((f) => ({ ...f, ...patch }));

  const save = async () => {
    setSaving(true);
    setErrors({});
    try {
      const next = await saveCommentRule(form);
      setForm(next);
      setSaved(next);
      notify.success('تم حفظ الرد التلقائي على التعليقات.');
    } catch (e) {
      if (e instanceof ApiError) setErrors(e.fields);
      notify.error('تعذّر الحفظ', { description: errorMessage(e) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card
      icon={MessageSquareReply}
      title="الرد التلقائي على التعليقات"
      description="يرد على كل تعليق جديد في صفحات فيسبوك وحسابات إنستجرام المربوطة، برد أسفل التعليق ورسالة خاصة لصاحبه."
    >
      {!data && !error ? (
        <div className="flex justify-center py-3">
          <DotsSpinner />
        </div>
      ) : !data && error ? (
        // The saved rule is unknown: an empty editable form would save over it.
        <p className="text-xs text-rose-700">تعذّر تحميل الرد التلقائي على التعليقات، فهو مقفول حتى يُقرأ من الخادم. أعد فتح الصفحة للمحاولة مرة أخرى.</p>
      ) : (
        <div className="space-y-4">
          <NeedsConnection ok={social} reason="الرد التلقائي مقفول لأنه لا توجد صفحة فيسبوك أو حساب إنستجرام مربوط. اربطهما من «ربط القنوات».">
            <Switch checked={form.enabled} onChange={(v) => set({ enabled: v })} label="تشغيل الرد التلقائي" description="عند الإيقاف لا يُرد على أي تعليق." />
            <Collapse open={form.enabled}>
              <div className="space-y-4">
                <Field label="الكلمات" hint="افصل بينها بفاصلة. عند تركها فارغة يُرد على كل تعليق." error={errors.words}>
                  <input value={form.words} onChange={(e) => set({ words: e.target.value })} placeholder="بكام، السعر، متاح" className={`${inputCls} max-w-sm`} />
                </Field>
                <Field label="الرد أسفل التعليق" hint="يظهر للجميع تحت التعليق." error={errors.publicText}>
                  <textarea
                    rows={2}
                    value={form.publicText}
                    onChange={(e) => set({ publicText: e.target.value })}
                    placeholder="تم إرسال التفاصيل في رسالة خاصة."
                    className={textareaCls}
                  />
                </Field>
                <Field label="الرسالة الخاصة" hint="تصل إلى صاحب التعليق مرة واحدة لكل تعليق." error={errors.privateText}>
                  <textarea
                    rows={3}
                    value={form.privateText}
                    onChange={(e) => set({ privateText: e.target.value })}
                    placeholder="أهلًا بك، السعر والتفاصيل في هذا الرابط:"
                    className={textareaCls}
                  />
                </Field>
              </div>
            </Collapse>
            <SettingFacts
              example="كلمة «السعر» محفوظة، وكتب أحدهم «السعر كام؟»: يصله الرد أسفل تعليقه ورسالة خاصة بالتفاصيل."
              affects="التعليقات الجديدة على كل المنشورات، إلا منشورًا له رد خاص من «الرد حسب المنشور»."
            />
            <FormActions saveLabel="حفظ" onSave={() => void save()} onCancel={() => setForm(saved)} cancelLabel="تراجع" disabled={!dirty} saving={saving} dirty={dirty} />
          </NeedsConnection>
        </div>
      )}
    </Card>
  );
}
