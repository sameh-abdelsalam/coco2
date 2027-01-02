import { Import, Link2 } from 'lucide-react';
import { ImportButton } from '@/components/common/ImportDialog';
import { SettingsStep, SettingsSteps } from '@/components/common/SettingsSteps';
import { PRODUCT_IMPORT } from '@/components/products/product-import';
import { canEdit } from '@/lib/permissions';
import { OldLinksPanel } from './OldLinksPanel';

/** Settings > النقل من متجر سابق: the products of another platform's store, and its old addresses. */
export function MovePage() {
  return (
    <SettingsSteps team>
      {canEdit('products') && (
        <SettingsStep
          id="products"
          icon={Import}
          title="نقل المنتجات"
          description="هل لديك متجر على منصة أخرى؟ انقل منتجاته من رابط المتجر أو من ملف Excel."
          example="اكتب رابط متجرك السابق، فتُقرأ منتجاته وتراجعها قبل الحفظ. ومن يفتح الرابط القديم للمنتج ينتقل إليه هنا."
          affects="المنتجات فقط: الأسماء والأسعار والمتغيرات والصور والوصف. المنتج الموجود بنفس الاسم لا يتكرر."
        >
          <p className="text-xs leading-relaxed text-[var(--c-text-2)]">
            من Shopify وWooCommerce وEasy Orders وWuilt وYouCan وZid وSalla وOdoo، وأي متجر آخر تظهر منتجاته في جوجل.
          </p>
          <ImportButton spec={{ ...PRODUCT_IMPORT, button: 'نقل المنتجات من رابط أو ملف' }} />
        </SettingsStep>
      )}
      <SettingsStep
        id="old-links"
        icon={Link2}
        title="الروابط القديمة"
        description="أين يذهب من يفتح رابطًا قديمًا من موقعك السابق؟"
        example="من يفتح رابط منتج قديم من جوجل ينتقل إلى المنتج نفسه هنا."
        affects="زوار الروابط القديمة فقط."
      >
        <OldLinksPanel />
      </SettingsStep>
    </SettingsSteps>
  );
}
