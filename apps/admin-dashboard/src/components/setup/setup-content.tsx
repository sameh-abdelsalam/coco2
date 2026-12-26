import type { ComponentType } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, CreditCard, PackagePlus, Palette, PlugZap, Tags, UserRound, UsersRound } from 'lucide-react';
import { RecoveryMessagesCard } from '@/components/abandoned-carts/RecoveryMessagesCard';
import { AdsSettings } from '@/components/ads/AdsPage';
import { ChannelsPage } from '@/components/channels/ChannelsPage';
import { ImportButton } from '@/components/common/ImportDialog';
import { ConfirmationBody } from '@/components/confirmation/ConfirmationPage';
import { CustomerSettings } from '@/components/customers/CustomerSettings';
import { CocoPaySettingsPage } from '@/components/payments/CocoPaySettingsPage';
import { PaymentAppSettingsPage } from '@/components/payments/PaymentAppSettingsPage';
import { PaymentAppsPage, ShippingCompanies } from '@/components/payments/PaymentAppsPage';
import { LowStockCard } from '@/components/products/LowStockCard';
import { PRODUCT_IMPORT } from '@/components/products/product-import';
import { ReturnWindowCard } from '@/components/returns/ReturnWindowCard';
import { ManagerApprovalSettings } from '@/components/settings/manager-auth/ManagerApprovalSettings';
import { StoreTab } from '@/components/settings/StoreTab';
import { PolicyTextCard } from '@/components/shipping/PolicyTextCard';
import { ShippingAppSettingsPage } from '@/components/shipping/ShippingAppSettingsPage';
import { ReviewSettings } from '@/components/suspect-orders/ReviewSettings';
import { Card } from '@/components/ui/card';
import { usePayGateway } from '@/lib/api/pay-gateway-api';
import { showsMethods, transferApps } from '@/lib/coco-pay';
import { useCollection } from '@/lib/collection';
import { countWords } from '@/lib/count-words';
import { integrationsStore, isCompany } from '@/lib/integrations-store';
import { productsStore } from '@/lib/products-store';
import type { SetupStep } from '@/lib/setup';

/** A row that opens a page of its own; the floating button brings the merchant back to the setup. */
const Open = ({ to, icon: Icon, text }: { to: string; icon: ComponentType<{ className?: string }>; text: string }) => (
  <Link
    to={to}
    className="motion-micro flex items-center gap-2.5 px-3 py-2.5 rounded-control border border-[var(--c-line)] text-sm text-[var(--c-text)] hover:bg-[var(--c-brand-soft)]"
  >
    <Icon className="w-4 h-4 shrink-0 text-[var(--c-brand)]" />
    <span className="grow">{text}</span>
    <ChevronLeft className="w-4 h-4 shrink-0 text-[var(--c-muted)]" />
  </Link>
);

function Products() {
  const [products] = useCollection(productsStore);
  return (
    <>
      <Card
        icon={PackagePlus}
        title="إضافة منتجاتك"
        description="واحدًا واحدًا، أو كلها مرة واحدة بملف Excel أو برابط متجرك السابق."
        aside={products.length > 0 && <span className="text-xs text-[var(--c-brand)]">{countWords(products.length, 'product')}</span>}
      >
        <ImportButton spec={PRODUCT_IMPORT} />
        <div className="space-y-2">
          <Open to="/products/new" icon={PackagePlus} text="إضافة منتج" />
          <Open to="/categories/new" icon={Tags} text="إضافة تصنيف" />
        </div>
      </Card>
      <LowStockCard />
    </>
  );
}

function Shipping() {
  const [apps] = useCollection(integrationsStore);
  // Its prices are what the step asks for, so the first company's settings open here.
  const company = apps.find((a) => a.kind === 'shipping' && isCompany(a.id) && a.installed && a.enabled);
  return (
    <>
      <ShippingCompanies />
      {company && <ShippingAppSettingsPage key={company.id} appId={company.id} />}
      <PolicyTextCard />
    </>
  );
}

function Payments() {
  const [apps] = useCollection(integrationsStore);
  const { devices } = usePayGateway();
  const transfers = transferApps(apps);
  const cod = apps.some((a) => a.id === 'cod' && a.installed && a.enabled);
  return (
    <>
      <PaymentAppsPage />
      {cod && <PaymentAppSettingsPage appId="cod" />}
      {transfers.length > 0 && <CocoPaySettingsPage />}
      {showsMethods(transfers, devices) && transfers.map((a) => <PaymentAppSettingsPage key={a.id} appId={a.id} />)}
    </>
  );
}

const Confirmation = () => (
  <>
    <ConfirmationBody way="official" tab="connect" />
    <ConfirmationBody way="official" tab="settings" inSetup />
  </>
);

const Customers = () => (
  <>
    <ReviewSettings />
    <CustomerSettings />
    <ReturnWindowCard />
  </>
);

const Channels = () => (
  <>
    <ChannelsPage />
    <AdsSettings />
  </>
);

const Design = () => (
  <Card icon={Palette} title="شكل متجرك" description="بالذكاء الاصطناعي، أو بتصميم مثل متجر يعجبك.">
    <Open to="/design" icon={Palette} text="فتح تصميم المتجر" />
  </Card>
);

const Account = () => (
  <>
    <Card icon={UsersRound} title="فريقك وحسابك" description="صفحات تفتحها وقت الحاجة.">
      <div className="space-y-2">
        <Open to="/team" icon={UsersRound} text="إضافة أعضاء الفريق وصلاحياتهم" />
        <Open to="/settings/subscription" icon={CreditCard} text="اشتراك المنصة" />
        <Open to="/settings/store-connection" icon={PlugZap} text="ربط موقعك الخاص بالمنصة" />
        <Open to="/settings/profile" icon={UserRound} text="بياناتك الشخصية وكلمة المرور" />
      </div>
    </Card>
    <ManagerApprovalSettings />
  </>
);

/** The settings of each step: the same blocks their own pages show. */
export const STEP_CONTENT: Record<SetupStep, ComponentType> = {
  store: StoreTab,
  products: Products,
  shipping: Shipping,
  payments: Payments,
  confirmation: Confirmation,
  customers: Customers,
  channels: Channels,
  carts: RecoveryMessagesCard,
  design: Design,
  account: Account,
};
