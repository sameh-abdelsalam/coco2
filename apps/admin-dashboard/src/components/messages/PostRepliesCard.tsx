import { useEffect, useRef, useState } from 'react';
import { META_AGE } from '@/lib/api/inbox-api';
import { Newspaper, Undo2 } from 'lucide-react';
import { cn } from 'cn';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Collapse } from '@/components/ui/collapse';
import { useOpenInView } from '@/hooks/use-open-in-view';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { StatusNote } from '@/components/data-table/status-note';
import { Field, FormActions, chipCls, inputCls, textareaCls, type FieldErrors } from '@/components/common/form';
import { ChannelIcon } from '@/components/messages/ChannelIcon';
import { fetchChannelPosts, fetchChannels, removePostRule, savePostRule, type ChannelPost, type CommentRule } from '@/lib/api/inbox-api';
import { ApiError, errorMessage } from '@/lib/api/client';
import { useLastSeen } from '@/lib/last-seen';
import { notify } from '@/lib/notify';
import { cairoFormat } from '@/lib/order-dates';

const dayFmt = cairoFormat({ day: '2-digit', month: '2-digit', year: 'numeric' });

const NEW_RULE: CommentRule = { enabled: true, words: '', publicText: '', privateText: '' };

/**
 * Owner 2026-12-05: a post can have its own comment answer, picked from the page's latest posts;
 * a post without one follows the general rule in the card above.
 */
export function PostRepliesCard() {
  const { data: channels } = useLastSeen('meta-channels', fetchChannels, { areas: ['meta'], maxAge: META_AGE });
  const social = (channels ?? []).filter((c) => c.kind !== 'whatsapp');
  const [channelId, setChannelId] = useState('');
  const current = channelId || social[0]?.id || '';
  const [reload, setReload] = useState(0);
  const { data: loaded, error } = useLastSeen(current ? `meta-posts:${current}` : '', async () => ({ channel: current, list: current ? await fetchChannelPosts(current) : [] }), {
    areas: ['meta'],
    again: reload,
    maxAge: META_AGE,
  });
  // The hook keeps the last list while another channel loads; only this channel's list is shown.
  const posts = loaded?.channel === current ? loaded.list : null;
  const [open, setOpen] = useState('');

  if (channels && social.length === 0) return null;
  return (
    <Card icon={Newspaper} title="الرد حسب المنشور" description="اختر منشورًا ليكون له رد وتعليق خاص به، وباقي المنشورات تتبع الرد التلقائي العام.">
      {social.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {social.map((c) => (
            <button key={c.id} type="button" onClick={() => (setChannelId(c.id), setOpen(''))} className={chipCls(current === c.id)}>
              <ChannelIcon kind={c.kind} />
              {c.name}
            </button>
          ))}
        </div>
      )}
      {!posts && !error ? (
        <div className="flex justify-center py-3">
          <DotsSpinner />
        </div>
      ) : error ? (
        <StatusNote tone="danger" text="تعذّر قراءة المنشورات من Meta." />
      ) : posts && posts.length === 0 ? (
        <StatusNote tone="info" text="لا توجد منشورات في هذا الحساب." />
      ) : (
        <div className="space-y-2">
          {posts?.map((p) => (
            <PostRow key={p.id} post={p} channelId={current} open={open === p.id} onToggle={() => setOpen(open === p.id ? '' : p.id)} onSaved={() => setReload((n) => n + 1)} />
          ))}
        </div>
      )}
    </Card>
  );
}

function PostRow({ post, channelId, open, onToggle, onSaved }: { post: ChannelPost; channelId: string; open: boolean; onToggle: () => void; onSaved: () => void }) {
  const start = post.rule ?? NEW_RULE;
  const [form, setForm] = useState<CommentRule>(start);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  // A reloaded rule replaces the form only when nothing was typed over the previous one.
  const prevStart = useRef(start);
  useEffect(() => {
    const next = post.rule ?? NEW_RULE;
    setForm((f) => (JSON.stringify(f) === JSON.stringify(prevStart.current) ? next : f));
    prevStart.current = next;
  }, [post.rule]);
  const set = (patch: Partial<CommentRule>) => setForm((f) => ({ ...f, ...patch }));
  const dirty = JSON.stringify(form) !== JSON.stringify(start);

  const save = async () => {
    setSaving(true);
    setErrors({});
    try {
      await savePostRule(channelId, post.id, form);
      notify.success('تم حفظ رد المنشور.');
      onSaved();
    } catch (e) {
      if (e instanceof ApiError) setErrors(e.fields);
      notify.error('تعذّر الحفظ', { description: errorMessage(e) });
    } finally {
      setSaving(false);
    }
  };
  const box = useRef<HTMLDivElement>(null);
  useOpenInView(open, box);
  const remove = async () => {
    try {
      await removePostRule(channelId, post.id);
      notify.success('أصبح المنشور يتبع الرد التلقائي العام.');
      onSaved();
    } catch (e) {
      notify.error('تعذّر الحذف', { description: errorMessage(e) });
    }
  };

  return (
    <div ref={box} className={cn('rounded-control border', open ? 'border-[var(--c-brand)]' : 'border-[var(--c-line)]')}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="w-full flex items-center gap-3 p-3 text-start cursor-pointer">
        {post.picture ? (
          <img src={post.picture} alt="" className="w-12 h-12 rounded-control object-cover shrink-0" />
        ) : (
          <span className="w-12 h-12 rounded-control bg-[var(--c-surface-2)] shrink-0" />
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-[var(--c-text)] truncate">{post.text || 'منشور بدون نص'}</span>
          <span className="block text-xs text-[var(--c-muted)]">
            {dayFmt.format(new Date(post.at))} - {post.rule ? (post.rule.enabled ? 'له رد خاص' : 'الرد متوقف لهذا المنشور') : 'يتبع الرد العام'}
          </span>
        </span>
      </button>
      <Collapse open={open}>
        <div className="space-y-4 border-t border-[var(--c-line)] p-3">
          <Switch checked={form.enabled} onChange={(v) => set({ enabled: v })} label="الرد على تعليقات هذا المنشور" description="عند الإيقاف لا يُرد على تعليقات هذا المنشور." />
          <Collapse open={form.enabled}>
            <div className="space-y-4">
              <Field label="الكلمات" hint="افصل بينها بفاصلة. عند تركها فارغة يُرد على كل تعليق." error={errors.words}>
                <input value={form.words} onChange={(e) => set({ words: e.target.value })} className={`${inputCls} max-w-sm`} />
              </Field>
              <Field label="الرد أسفل التعليق" error={errors.publicText}>
                <textarea rows={2} value={form.publicText} onChange={(e) => set({ publicText: e.target.value })} className={textareaCls} />
              </Field>
              <Field label="الرسالة الخاصة" error={errors.privateText}>
                <textarea rows={3} value={form.privateText} onChange={(e) => set({ privateText: e.target.value })} className={textareaCls} />
              </Field>
            </div>
          </Collapse>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {post.rule ? (
              <button
                type="button"
                onClick={() => void remove()}
                className="motion-micro motion-press inline-flex items-center gap-1.5 text-xs text-[var(--c-text-2)] hover:text-[var(--c-text)] cursor-pointer"
              >
                <Undo2 className="w-4 h-4" />
                الرجوع إلى الرد العام
              </button>
            ) : (
              <span />
            )}
            <FormActions saveLabel="حفظ" onSave={() => void save()} disabled={!dirty && !!post.rule} saving={saving} dirty={dirty} />
          </div>
        </div>
      </Collapse>
    </div>
  );
}
