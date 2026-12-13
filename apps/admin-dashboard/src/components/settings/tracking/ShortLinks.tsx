import React, { useEffect, useState } from 'react';
import { MousePointerClick, Plus, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/data-table';
import { CopyField } from '@/components/common/CopyField';
import { FieldError } from '@/components/common/form';
import { createLink, deleteLink, loadLinks, shortLinkUrl, type ShortLink } from '@/lib/api/ads-api';
import { errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';

/**
 * Short campaign links with their click counts: the link built above becomes
 * cocoorders.com/api/v1/go/<code>, which opens it and counts every click.
 */
export const ShortLinks: React.FC<{ name: string; url: string; platform: string }> = ({ name, url, platform }) => {
  const [links, setLinks] = useState<ShortLink[]>([]);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState<ShortLink | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let alive = true;
    loadLinks().then(
      (list) => alive && setLinks(list),
      (e) => {
        if (!alive) return;
        setLoadFailed(true);
        notify.error('تعذّر تحميل الروابط المختصرة', { description: errorMessage(e) });
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  const create = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const res = await createLink(name.trim() || 'رابط حملة', url, platform);
      setError(res.fields?.url ?? res.fields?.name ?? '');
      if (res.link) setLinks((l) => [res.link!, ...l]);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={create}
        disabled={creating}
        className="motion-micro motion-press inline-flex items-center gap-1.5 px-4 py-2 rounded-control bg-[var(--c-brand)] hover:bg-[var(--c-brand-hover)] text-[var(--c-on-brand)] text-sm font-bold cursor-pointer"
      >
        <Plus className="w-4 h-4" />
        إنشاء رابط مختصر لهذا الرابط
      </button>
      <FieldError message={error} />
      {loadFailed && <p className="text-xs text-rose-700">تعذّر تحميل الروابط المختصرة السابقة.</p>}
      {links.length > 0 && (
        <ul className="rounded-container border border-[var(--c-line)] divide-y divide-[var(--c-line)]">
          {links.map((l) => (
            <li key={l.id} className="p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[var(--c-text)]">{l.name}</span>
                <span className="inline-flex items-center gap-3">
                  <span className="inline-flex items-center gap-1 font-bold text-[var(--c-brand)]">
                    <MousePointerClick className="w-3.5 h-3.5" />
                    {l.clicks} نقرة
                  </span>
                  <button
                    type="button"
                    onClick={() => setDeleting(l)}
                    aria-label={`حذف الرابط ${l.name}`}
                    className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] text-rose-700 border border-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </span>
              </div>
              <CopyField value={shortLinkUrl(l.code)} label={`الرابط المختصر ${l.name}`} />
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={!!deleting}
        title="حذف الرابط المختصر"
        description={`سيتوقف الرابط «${deleting?.name ?? ''}» عن العمل في الإعلانات التي تستخدمه.`}
        confirmLabel="حذف الرابط"
        destructive
        doneMessage={false}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          const l = deleting!;
          setDeleting(null);
          if (await deleteLink(l.id)) setLinks((list) => list.filter((x) => x.id !== l.id));
        }}
      />
    </div>
  );
};
