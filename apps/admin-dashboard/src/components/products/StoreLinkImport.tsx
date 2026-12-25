import { useEffect, useRef, useState } from 'react';
import type { LinkImportProps } from '@/components/common/ImportDialog';
import { Field, UnitInput, inputCls } from '@/components/common/form';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { errorMessage } from '@/lib/api/client';
import { readStore, type RemoteStore } from '@/lib/api/store-import-api';
import { countWords } from '@/lib/count-words';
import { CURRENCY } from '@/lib/money';
import type { ImportedProduct } from './product-import';
import { askedCurrency, linkRows, needsStock } from './store-link';

const btn =
  'motion-micro motion-press px-4 py-2 rounded-control text-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)]';

/** Moving the products of the merchant's previous store by its address (owner, 2026-12-25). */
export function StoreLinkImport({ onRows }: LinkImportProps<ImportedProduct>) {
  const [url, setUrl] = useState('');
  const [progress, setProgress] = useState<{ found: number; left: number }>();
  const [error, setError] = useState('');
  const [store, setStore] = useState<RemoteStore>();
  const [rate, setRate] = useState('');
  const [stock, setStock] = useState('');
  const reading = useRef<AbortController>(null);
  // Closing the window stops the reading.
  useEffect(() => () => reading.current?.abort(), []);

  const read = async () => {
    if (progress || !url.trim()) return;
    const stop = new AbortController();
    reading.current = stop;
    setError('');
    setProgress({ found: 0, left: 0 });
    try {
      const got = await readStore(url.trim(), (found, left) => setProgress({ found, left }), stop.signal);
      if (stop.signal.aborted) return;
      if (!got.products.length) setError('لا توجد منتجات يمكن قراءتها في هذا الموقع. انقل منتجاتك بملف Excel بدلًا من الرابط.');
      else if (askedCurrency(got) === undefined && !needsStock(got) && !got.missed) onRows(got.label || url, linkRows(got, { rate: 1, stock: 0 }));
      else setStore(got);
    } catch (e) {
      if (!stop.signal.aborted) setError(errorMessage(e));
    } finally {
      if (!stop.signal.aborted) setProgress(undefined);
    }
  };

  if (store) {
    const currency = askedCurrency(store);
    const stockAsked = needsStock(store);
    const next = () => {
      if (currency !== undefined && !(Number(rate) > 0)) return setError('اكتب قيمة عملة متجرك بالجنيه.');
      if (stockAsked && stock === '') return setError('اكتب المخزون، أو 0 لتظهر المنتجات غير متوفرة حتى تكتب مخزونها.');
      onRows(store.label || url, linkRows(store, { rate: Number(rate) || 1, stock: Number(stock) || 0 }));
    };
    return (
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          next();
        }}
      >
        <p className="text-xs text-[var(--c-text)]">
          تمت قراءة {countWords(store.products.length, 'product', true)}
          {store.label && ` من ${store.label}`}.{store.missed > 0 && ' توقف موقعك عن الرد في بعض الصفحات، وقد تنقص منتجات. أعد القراءة لاحقًا لإضافة الناقص فقط.'}
        </p>
        {currency !== undefined && (
          <Field
            label={currency ? `كم جنيهًا تساوي 1 ${currency}؟` : 'كم جنيهًا تساوي وحدة واحدة من عملة متجرك السابق؟'}
            hint={currency ? 'أسعار متجرك السابق بهذه العملة، وتُحوّل إلى الجنيه.' : 'لم يذكر موقعك عملته. إذا كانت الأسعار بالجنيه فاكتب 1.'}
          >
            <UnitInput value={rate} onChange={setRate} unit={CURRENCY} label="قيمة العملة بالجنيه" />
          </Field>
        )}
        {stockAsked && (
          <Field label="مخزون المنتجات التي لا يذكر موقعك كميتها" hint="يُكتب هذا العدد لكل متغير متاح للبيع، ثم تعدله لكل منتج. ما نفد في موقعك يبقى 0.">
            <UnitInput value={stock} onChange={setStock} unit="قطعة" label="المخزون" integer />
          </Field>
        )}
        {error && (
          <p role="alert" className="text-xs text-rose-700">
            {error}
          </p>
        )}
        <button type="submit" className={btn}>
          متابعة
        </button>
      </form>
    );
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void read();
      }}
    >
      <Field
        label="رابط متجرك السابق"
        hint="Shopify وWooCommerce وEasy Orders وWuilt وYouCan وZid وSalla وOdoo، وأي متجر آخر تظهر منتجاته في جوجل. تُنقل الأسماء والأسعار والمتغيرات والصور والوصف، وينتقل من يفتح الرابط القديم إلى المنتج هنا."
      >
        <input value={url} onChange={(e) => setUrl(e.target.value)} disabled={!!progress} dir="ltr" inputMode="url" placeholder="https://mystore.com" className={inputCls} />
      </Field>
      {error && (
        <p role="alert" className="text-xs text-rose-700">
          {error}
        </p>
      )}
      {progress ? (
        <p className="flex items-center gap-2 text-xs text-[var(--c-text-2)]" role="status">
          <DotsSpinner className="text-[var(--c-brand)]" />
          {progress.found ? `تمت قراءة ${countWords(progress.found, 'product', true)}، والقراءة مستمرة. اترك هذه النافذة مفتوحة.` : 'جارٍ فتح متجرك'}
        </p>
      ) : (
        <button type="submit" disabled={!url.trim()} className={btn}>
          قراءة المنتجات
        </button>
      )}
    </form>
  );
}
