import { ScrollText } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Field, SectionActions, textareaCls } from '@/components/common/form';
import { useSettingsDraft } from '@/lib/settings-draft';
import type { StoreSettings } from '@/lib/settings-store';

/**
 * The policy text the customer reads on every product page (`store.shippingPolicy`,
 * `store.returnPolicy`), unless the product has its own. Not the shipping company's
 * «من يدفع المصاريف» rules, which are numbers on each company's page.
 */
export function PolicyTextCard() {
  const { draft, setDraft, partOf } = useSettingsDraft();
  const s = draft.store;
  const set = (p: Partial<StoreSettings['store']>) => setDraft((d) => ({ ...d, store: { ...d.store, ...p } }));
  return (
    <Card icon={ScrollText} title="نص سياسة الشحن والاستبدال" description="يظهر للعميل في صفحة كل منتج، إلا المنتج الذي كتبت له سياسة خاصة.">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Field label="سياسة الشحن">
          <textarea
            value={s.shippingPolicy}
            onChange={(e) => set({ shippingPolicy: e.target.value })}
            rows={4}
            placeholder="يصل الطلب خلال 2 إلى 4 أيام عمل..."
            className={textareaCls}
          />
        </Field>
        <Field label="سياسة الاستبدال والاسترجاع">
          <textarea
            value={s.returnPolicy}
            onChange={(e) => set({ returnPolicy: e.target.value })}
            rows={4}
            placeholder="يمكن الاستبدال خلال 14 يومًا من الاستلام..."
            className={textareaCls}
          />
        </Field>
      </div>
      <SectionActions saveLabel="حفظ نص السياسات" section={partOf('store')('policies', ['shippingPolicy', 'returnPolicy'])} />
    </Card>
  );
}
