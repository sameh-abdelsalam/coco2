import { countWords } from '@/lib/count-words';
import type { ImportRow, ImportSpec } from '@/components/common/ImportDialog';
import { errorMessage } from '@/lib/api/client';
import { saveOldLinks } from '@/lib/api/old-links-api';
import { categoriesStore } from '@/lib/categories-store';
import { notify } from '@/lib/notify';
import { productsStore } from '@/lib/products-store';

type Pair = { from: string; to: string };

const FROM = 'الرابط القديم';
const TO = 'الصفحة الجديدة';

/** The store page a cell names: a product by name or code, a category by name, or a link of the store. */
function pageOf(cell: string): string | undefined {
  const v = cell.trim();
  if (!v) return undefined;
  const product = productsStore.getAll().find((p) => p.name.trim() === v || p.code === v);
  if (product) return `/product/${product.id}`;
  const category = categoriesStore.getAll().find((c) => c.name.trim() === v);
  if (category) return `/category/${category.id}`;
  return v.startsWith('/') || /^https?:\/\//i.test(v) ? v : undefined;
}

function read(records: Record<string, string>[]): ImportRow<Pair>[] {
  return records.map((r, i) => {
    const from = (r[FROM] ?? '').trim();
    const row = { line: i + 2, label: from || 'بدون رابط' };
    if (!from) return { ...row, error: 'اكتب الرابط القديم.' };
    const to = pageOf(r[TO] ?? '');
    return to ? { ...row, value: { from, to } } : { ...row, error: 'لا يوجد منتج أو قسم بهذا الاسم.' };
  });
}

export const OLD_LINKS_IMPORT: ImportSpec<Pair> = {
  title: 'استيراد الروابط القديمة من ملف',
  hint: 'سطر لكل رابط: الرابط كما كان في موقعك السابق، والصفحة الجديدة هي اسم المنتج أو كوده، أو اسم القسم، أو رابط الصفحة في متجرك.',
  headers: [FROM, TO],
  synonyms: {
    [FROM]: ['رابط قديم', 'old link', 'old url', 'from', 'redirect from'],
    [TO]: ['رابط جديد', 'المنتج', 'اسم المنتج', 'new link', 'new url', 'to', 'redirect to'],
  },
  example: [
    ['https://example.com/products/leather-wallet', 'محفظة جلد'],
    ['https://example.com/collections/watches', 'ساعات'],
  ],
  templateName: 'coco-old-links-template.csv',
  read,
  saveAll: async (pairs) => {
    try {
      await saveOldLinks(pairs);
    } catch (e) {
      notify.error('تعذّر حفظ الروابط القديمة', { description: errorMessage(e) });
      return errorMessage(e);
    }
    notify.success(`تم حفظ ${countWords(pairs.length, 'link', true)}`);
    return undefined;
  },
  noun: 'link',
};
