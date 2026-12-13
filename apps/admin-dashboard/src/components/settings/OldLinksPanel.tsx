import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { CardTable } from '@/components/ui/card';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { ConfirmDialog, EmptyTableRow, TABLE_PAGE_SIZE } from '@/components/data-table';
import { Field, inputCls } from '@/components/common/form';
import { ImportButton } from '@/components/common/ImportDialog';
import { SearchSelect } from '@/components/common/SearchSelect';
import { TablePagination } from '@/components/common/table-pagination';
import { useCollection } from '@/lib/collection';
import { errorMessage } from '@/lib/api/client';
import { deleteOldLink, fetchOldLinks, saveOldLinks, type OldLink } from '@/lib/api/old-links-api';
import { fetchLandingPages } from '@/lib/api/pages-api';
import { useCategories } from '@/lib/categories-store';
import { useLastSeen } from '@/lib/last-seen';
import { useLiveTick } from '@/lib/live-areas';
import { notify } from '@/lib/notify';
import { productsStore } from '@/lib/products-store';
import { OLD_LINKS_IMPORT } from './old-links-import';

/**
 * Settings > الروابط القديمة (owner, 2026-12-13): addresses of the store's previous website and the
 * page each one opens now, so its search results, ads and shared links keep working.
 */
export function OldLinksPanel() {
  const [products] = useCollection(productsStore);
  const categories = useCategories();
  const landing = useLastSeen('landing-pages-for-links', fetchLandingPages, useLiveTick('pages'));
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [again, setAgain] = useState(0);
  const links = useLastSeen(`old-links:${search.trim()}:${page}`, () => fetchOldLinks(search.trim(), page), again + useLiveTick('old-links'));
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [errors, setErrors] = useState<{ from?: string; to?: string }>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<OldLink | null>(null);

  const options = [
    { value: '/', label: 'الصفحة الرئيسية' },
    { value: '/products', label: 'كل المنتجات' },
    ...categories.map((c) => ({ value: `/category/${c.id}`, label: `قسم: ${c.name}` })),
    ...products.map((p) => ({ value: `/product/${p.id}`, label: `منتج: ${p.name}` })),
    ...(landing.data ?? []).filter((l) => l.published).map((l) => ({ value: `/${l.slug}`, label: `صفحة هبوط: ${l.title || l.slug}` })),
  ];
  const names = new Map(options.map((o) => [o.value, o.label]));

  const add = async () => {
    const missing = { from: from.trim() ? undefined : 'اكتب الرابط القديم.', to: to ? undefined : 'اختر الصفحة الجديدة.' };
    setErrors(missing);
    if (missing.from || missing.to || saving) return;
    setSaving(true);
    try {
      await saveOldLinks([{ from, to }]);
      notify.success('تمت إضافة الرابط', { description: 'من يفتح الرابط القديم ينتقل الآن إلى الصفحة الجديدة.' });
      setFrom('');
      setTo('');
      setPage(1);
      setAgain((n) => n + 1);
    } catch (e) {
      setErrors({ from: errorMessage(e) });
      notify.error('تعذّر إضافة الرابط', { description: errorMessage(e) });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (l: OldLink) => {
    try {
      await deleteOldLink(l.id);
      notify.success('حُذف الرابط القديم');
      setPage(1);
      setAgain((n) => n + 1);
    } catch (e) {
      notify.error('تعذّر حذف الرابط', { description: errorMessage(e) });
    }
  };

  const rows = links.data?.data ?? [];
  const total = links.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / TABLE_PAGE_SIZE));
  return (
    <>
      <Field label="الرابط القديم" hint="انسخ رابط الصفحة كما كان في موقعك السابق." error={errors.from}>
        <input
          value={from}
          onChange={(e) => (setFrom(e.target.value), setErrors({}))}
          dir="ltr"
          placeholder="https://example.com/products/leather-wallet"
          className={`${inputCls} max-w-sm text-right`}
        />
      </Field>
      <Field label="الصفحة الجديدة" hint="الصفحة التي يفتحها الرابط القديم في متجرك الآن." error={errors.to}>
        <SearchSelect
          value={to}
          onChange={(v) => (setTo(v), setErrors({}))}
          options={options}
          label="الصفحة الجديدة"
          placeholder="ابحث عن منتج أو قسم"
          invalid={!!errors.to}
          className="max-w-sm"
        />
      </Field>
      <button
        type="button"
        onClick={() => void add()}
        disabled={saving}
        className="motion-micro motion-press px-5 py-2 rounded-control bg-[var(--c-brand)] text-[var(--c-on-brand)] text-sm hover:bg-[var(--c-brand-hover)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
      >
        {saving && <DotsSpinner className="text-white" />}
        إضافة الرابط
      </button>

      <div className="flex flex-col md:flex-row md:items-center gap-2 pt-3 border-t border-[var(--c-line)]">
        <div className="flex-1">
          <input
            type="search"
            value={search}
            onChange={(e) => (setSearch(e.target.value), setPage(1))}
            placeholder="ابحث في الروابط القديمة..."
            aria-label="ابحث في الروابط القديمة"
            className={`${inputCls} max-w-sm`}
          />
        </div>
        <ImportButton spec={OLD_LINKS_IMPORT} />
      </div>
      <CardTable>
        <table className="even-cols w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line-strong)] text-[var(--c-text)] text-xs font-bold">
              {['الرابط القديم', 'الصفحة الجديدة', 'إجراءات'].map((h) => (
                <th key={h} className="py-3 px-1.5 text-center font-bold leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--c-line)] text-xs">
            {rows.length === 0 ? (
              <EmptyTableRow
                colSpan={3}
                filtered={!!search.trim()}
                loading={links.data === null && links.loading}
                failed={links.data === null && !!links.error}
                empty="لا توجد روابط قديمة. أضفها إذا نقلت متجرك من موقع آخر."
                noMatch="لا يوجد رابط بهذا البحث."
              />
            ) : (
              rows.map((l) => (
                <tr key={l.id}>
                  <td className="py-2 px-1.5 break-all" dir="ltr">
                    {l.from}
                  </td>
                  <td className="py-2 px-1.5 break-words">{names.get(l.to) ?? <span dir="ltr">{l.to}</span>}</td>
                  <td className="py-2 px-1.5">
                    <button
                      type="button"
                      title="حذف"
                      aria-label={`حذف ${l.from}`}
                      onClick={() => setDeleting(l)}
                      className="motion-micro motion-press inline-flex items-center justify-center w-8 h-8 rounded-icon border border-[var(--c-line)] bg-[var(--c-surface)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-rose-700" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </CardTable>
      {total > TABLE_PAGE_SIZE && <TablePagination page={Math.min(page, totalPages)} totalPages={totalPages} onPage={setPage} shown={rows.length} total={total} noun="رابط" />}

      <ConfirmDialog
        open={deleting !== null}
        destructive
        title="حذف الرابط القديم"
        description="من يفتح هذا الرابط بعد الحذف ستظهر له رسالة أن الصفحة غير موجودة."
        confirmLabel="حذف الرابط"
        doneMessage={false}
        onConfirm={() => {
          const l = deleting;
          setDeleting(null);
          if (l) void remove(l);
        }}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}
