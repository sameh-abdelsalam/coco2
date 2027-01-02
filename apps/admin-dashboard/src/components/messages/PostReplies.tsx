import { useEffect, useRef, useState, type ReactNode } from 'react';
import { META_AGE } from '@/lib/api/inbox-api';
import { ChevronLeft, Newspaper, Undo2 } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Collapse } from '@/components/ui/collapse';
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
 * Owner 2026-12-05: a post can have its own comment answer, picked from the page's latest posts; a post
 * without one follows the general rule (`general`, shown above the list). Choosing a post opens its
 * answer as a page of its own (`?post=`, owner 2027-01-02), with one save.
 */
export function PostReplies({ general }: { general: ReactNode }) {
  const [params, setParams] = useSearchParams();
  const { data: channels } = useLastSeen('meta-channels', fetchChannels, { areas: ['meta'], maxAge: META_AGE });
  const social = (channels ?? []).filter((c) => c.kind !== 'whatsapp');
  const [channelId, setChannelId] = useState(params.get('channel') ?? '');
  const current = channelId || social[0]?.id || '';
  const [reload, setReload] = useState(0);
  const { data: loaded, error } = useLastSeen(current ? `meta-posts:${current}` : '', async () => ({ channel: current, list: current ? await fetchChannelPosts(current) : [] }), {
    areas: ['meta'],
    again: reload,
    maxAge: META_AGE,
  });
  // The hook keeps the last list while another channel loads; only this channel's list is shown.
  const posts = loaded?.channel === current ? loaded.list : null;
  const post = posts?.find((p) => p.id === params.get('post'));
  if (post) return <PostPage key={post.id} post={post} channelId={current} onClose={() => setParams({}, { state: { tab: true } })} onSaved={() => setReload((n) => n + 1)} />;

  if (channels && social.length === 0) return <>{general}</>;
  return (
    <>
      {general}
      <Card icon={Newspaper} title="الرد حسب المنشور" description="اختر منشورًا ليكون له رد وتعليق خاص به، وباقي المنشورات تتبع الرد التلقائي العام.">
        {social.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {social.map((c) => (
              <button key={c.id} type="button" onClick={() => setChannelId(c.id)} className={chipCls(current === c.id)}>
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
              <PostRow key={p.id} post={p} onOpen={() => setParams({ channel: current, post: p.id }, { state: { tab: true } })} />
            ))}
          </div>
        )}
      </Card>
    </>
  );
}

const ruleWords = (post: ChannelPost) => (post.rule ? (post.rule.enabled ? 'له رد خاص' : 'الرد متوقف لهذا المنشور') : 'يتبع الرد العام');

function PostRow({ post, onOpen }: { post: ChannelPost; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="motion-micro w-full rounded-control border border-[var(--c-line)] hover:bg-[var(--c-surface-2)] flex items-center gap-3 p-3 text-start cursor-pointer"
    >
      {post.picture ? (
        <img src={post.picture} alt="" className="w-12 h-12 rounded-control object-cover shrink-0" />
      ) : (
        <span className="w-12 h-12 rounded-control bg-[var(--c-surface-2)] shrink-0" />
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-[var(--c-text)] truncate">{post.text || 'منشور بدون نص'}</span>
        <span className="block text-xs text-[var(--c-muted)]">
          {dayFmt.format(new Date(post.at))} - {ruleWords(post)}
        </span>
      </span>
      <ChevronLeft className="w-4 h-4 shrink-0 text-[var(--c-muted)]" />
    </button>
  );
}

function PostPage({ post, channelId, onClose, onSaved }: { post: ChannelPost; channelId: string; onClose: () => void; onSaved: () => void }) {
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
      onClose();
    } catch (e) {
      if (e instanceof ApiError) setErrors(e.fields);
      notify.error('تعذّر الحفظ', { description: errorMessage(e) });
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    try {
      await removePostRule(channelId, post.id);
      notify.success('أصبح المنشور يتبع الرد التلقائي العام.');
      onSaved();
      onClose();
    } catch (e) {
      notify.error('تعذّر الحذف', { description: errorMessage(e) });
    }
  };

  return (
    <>
      <Card icon={Newspaper} title="رد هذا المنشور" description={post.text || 'منشور بدون نص'}>
        <p className="text-xs text-[var(--c-text-2)]">
          {dayFmt.format(new Date(post.at))} - {ruleWords(post)}
        </p>
        <Switch checked={form.enabled} onChange={(v) => set({ enabled: v })} label="الرد على تعليقات هذا المنشور" description="عند الإيقاف لا يُرد على تعليقات هذا المنشور." />
        <Collapse open={form.enabled} innerClassName="space-y-4">
          <Field label="الكلمات" hint="افصل بينها بفاصلة. عند تركها فارغة يُرد على كل تعليق." error={errors.words}>
            <input value={form.words} onChange={(e) => set({ words: e.target.value })} className={inputCls} />
          </Field>
          <Field label="الرد أسفل التعليق" error={errors.publicText}>
            <textarea rows={2} value={form.publicText} onChange={(e) => set({ publicText: e.target.value })} className={textareaCls} />
          </Field>
          <Field label="الرسالة الخاصة" error={errors.privateText}>
            <textarea rows={3} value={form.privateText} onChange={(e) => set({ privateText: e.target.value })} className={textareaCls} />
          </Field>
        </Collapse>
        {post.rule && (
          <button
            type="button"
            onClick={() => void remove()}
            className="motion-micro motion-press inline-flex items-center gap-1.5 text-xs text-[var(--c-text-2)] hover:text-[var(--c-text)] cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
            الرجوع إلى الرد العام
          </button>
        )}
      </Card>
      <FormActions saveLabel="حفظ رد المنشور" onSave={() => void save()} onCancel={onClose} disabled={!dirty && !!post.rule} saving={saving} dirty={dirty} />
    </>
  );
}
