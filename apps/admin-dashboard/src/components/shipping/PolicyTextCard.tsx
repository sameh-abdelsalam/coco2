import { ScrollText } from 'lucide-react';
import { SettingsStep, SettingsSteps } from '@/components/common/SettingsSteps';
import { Field, textareaCls } from '@/components/common/form';
import { useSettingsDraft } from '@/lib/settings-draft';
import type { StoreSettings } from '@/lib/settings-store';

/**
 * The policy text the customer reads on every product page (`store.shippingPolicy`,
 * `store.returnPolicy`), unless the product has its own. Not the shipping company's
 * «من يدفع المصاريف» rules, which are numbers on each company's page.
 */
export function PolicyTextCard() {
  const { saved, draft, setDraft, partOf } = useSettingsDraft();
  const s = draft.store;
  const set = (p: Partial<StoreSettings['store']>) => setDraft((d) => ({ ...d, store: { ...d.store, ...p } }));
  return (
    <SettingsSteps first="policy">
      <SettingsStep
        id="policy"
        icon={ScrollText}
        title="نص سياسة الشحن والاستبدال"
        description="ماذا يقرأ العميل عن الشحن والاستبدال في صفحة المنتج؟"
        value={saved.store.shippingPolicy.trim() || saved.store.returnPolicy.trim() ? 'مكتوب' : 'غير مكتوب'}
        example="«يصل الطلب خلال 2 إلى 4 أيام عمل» و«يمكن الاستبدال خلال 14 يومًا من الاستلام»."
        affects="صفحة كل منتج، إلا المنتج الذي كُتبت له سياسة خاصة. النص للقراءة فقط: من يدفع المصاريف يُحدد في إعدادات شركة الشحن."
        section={partOf('store')('policies', ['shippingPolicy', 'returnPolicy'])}
      >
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
      </SettingsStep>
    </SettingsSteps>
  );
}
