import React, { useEffect, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import {
  BadgeCheck,
  Banknote,
  ChartColumn,
  Clock,
  Globe,
  Import,
  LayoutGrid,
  Megaphone,
  MessageCircle,
  MessageSquareCheck,
  MessageSquareText,
  MessagesSquare,
  PackageCheck,
  PackageSearch,
  Printer,
  Radio,
  ReceiptText,
  ScrollText,
  Share2,
  ShieldAlert,
  ShieldCheck,
  ShoppingBasket,
  ShoppingCart,
  Smartphone,
  Star,
  Store,
  Truck,
  UserRound,
  Users,
  UsersRound,
  WalletCards,
} from 'lucide-react';
import { RecoveryMessagesCard } from '@/components/abandoned-carts/RecoveryMessagesCard';
import { EventsSettings } from '@/components/ads/EventsSettings';
import { SocialCard, WhatsAppCard } from '@/components/channels/MetaChannelsCards';
import { PlatformsPage } from '@/components/channels/PlatformsPage';
import { SideTabs, type SideTab } from '@/components/common/SideTabs';
import { CustomerSettings } from '@/components/customers/CustomerSettings';
import { CommentReplyCard } from '@/components/messages/CommentReplyCard';
import { PostReplies } from '@/components/messages/PostReplies';
import { CocoPayPage } from '@/components/payments/CocoPayPage';
import { CodPage } from '@/components/payments/CodSettings';
import { TransfersPage } from '@/components/payments/TransferAccounts';
import { TransferTimesPage } from '@/components/payments/TransferTimes';
import { UpfrontPage } from '@/components/payments/UpfrontPayment';
import { LowStockCard } from '@/components/products/LowStockCard';
import { ReturnWindowCard } from '@/components/returns/ReturnWindowCard';
import { PolicyTextCard } from '@/components/shipping/PolicyTextCard';
import { ShippingCompanies } from '@/components/shipping/ShippingCompanies';
import { TeamManagementPage } from '@/components/team/TeamManagementPage';
import { can, currentUser } from '@/lib/api/session';
import { useCollection } from '@/lib/collection';
import { settingsStore } from '@/lib/settings-store';
import { CallsPage, ConfirmationMessagesPage } from './confirmation/ConfirmationPages';
import { WATemplatesCards } from './confirmation/WATemplatesCards';
import { DeviceSettings } from './DeviceSettings';
import { DomainPage } from './DomainPage';
import { ManagerApprovalSettings, prefetchApprovalStatus } from './manager-auth/ManagerApprovalSettings';
import { MovePage } from './MovePage';
import { ProfileSettings } from './ProfileSettings';
import { StoreSettings } from './StoreSettings';
import { SubscriptionSettings } from './SubscriptionSettings';
import { MetaAudiencesCard } from './tracking/MetaAudiencesCard';
import { MetaCatalogCard } from './tracking/MetaCatalogCard';
import { ProductFeedCard } from './tracking/ProductFeedCard';

type SettingsTab = SideTab & {
  page: () => ReactNode;
  /** Who else opens it: members with one of these permissions, or every member. Without it, the owner only. */
  open?: string[] | 'all';
};

function CatalogPage() {
  const [[{ store }]] = useCollection(settingsStore);
  return (
    <>
      <MetaCatalogCard />
      <ProductFeedCard storeLink={store.link} />
    </>
  );
}

function SubscriptionPage() {
  const [[{ store }]] = useCollection(settingsStore);
  return <SubscriptionSettings storePhone={store.phone || store.whatsapp} />;
}

/** Every setting of the store, the most important group first (owner, 2027-01-02). */
export const SETTINGS_TABS: SettingsTab[] = [
  // المتجر
  { id: 'store', group: 'المتجر', label: 'بيانات المتجر', icon: Store, about: 'رابط المتجر وتشغيله واسمه وشعاره وبيانات التواصل.', page: () => <StoreSettings /> },
  {
    id: 'move',
    group: 'المتجر',
    label: 'النقل من متجر سابق',
    icon: Import,
    about: 'نقل المنتجات والروابط القديمة من متجر سابق.',
    page: () => <MovePage />,
    open: ['catalog.manage', 'settings.manage'],
  },
  { id: 'domain', group: 'المتجر', label: 'الدومين الخاص', icon: Globe, about: 'فتح المتجر من دومين باسمك.', page: () => <DomainPage /> },
  // الشحن والمنتجات
  {
    id: 'shipping',
    group: 'الشحن والمنتجات',
    label: 'شركات الشحن',
    icon: Truck,
    about: 'من يوصل الطلبات، وسعر كل محافظة.',
    page: () => <ShippingCompanies />,
    open: ['settings.manage'],
  },
  {
    id: 'policy',
    group: 'الشحن والمنتجات',
    label: 'السياسة والمرتجعات',
    icon: ScrollText,
    about: 'نص السياسة في المتجر، ومدة المرتجع والاستبدال.',
    page: () => (
      <>
        <PolicyTextCard />
        <ReturnWindowCard />
      </>
    ),
  },
  { id: 'stock', group: 'الشحن والمنتجات', label: 'تنبيه المخزون', icon: PackageSearch, about: 'متى يُعد المنتج قاربًا على النفاد.', page: () => <LowStockCard /> },
  // الدفع
  {
    id: 'cod',
    group: 'الدفع',
    label: 'الدفع عند الاستلام',
    icon: Banknote,
    about: 'متى يظهر الدفع عند الاستلام للعميل، ورسومه.',
    page: () => <CodPage />,
    open: ['settings.manage'],
  },
  {
    id: 'coco-pay',
    group: 'الدفع',
    label: 'تطبيق كوكو باي والهواتف',
    icon: Smartphone,
    about: 'الهواتف التي تقرأ رسائل التحويل وتؤكد الدفع تلقائيًا.',
    page: () => <CocoPayPage />,
    open: ['settings.manage'],
  },
  {
    id: 'transfers',
    group: 'الدفع',
    label: 'طرق التحويل',
    icon: ReceiptText,
    about: 'الأرقام والحسابات التي يحوّل إليها العميل.',
    page: () => <TransfersPage />,
    open: ['settings.manage'],
  },
  {
    id: 'upfront',
    group: 'الدفع',
    label: 'الدفع المقدم والمكافآت',
    icon: WalletCards,
    about: 'ما يمكن للعميل دفعه مقدمًا، ومكافأته على ذلك.',
    page: () => <UpfrontPage />,
    open: ['settings.manage'],
  },
  {
    id: 'transfer-times',
    group: 'الدفع',
    label: 'مواعيد التحويل',
    icon: Clock,
    about: 'مهلة التحويل وموعد التذكير.',
    page: () => <TransferTimesPage />,
    open: ['settings.manage'],
  },
  // الطلبات
  { id: 'whatsapp', group: 'الطلبات', label: 'رقم واتساب', icon: MessageCircle, about: 'الرقم الذي تُرسل منه رسائل الطلبات.', page: () => <WhatsAppCard /> },
  {
    id: 'confirmation',
    group: 'الطلبات',
    label: 'رسائل التأكيد والتذكير',
    icon: MessageSquareCheck,
    about: 'طلب التأكيد من العميل، وتذكيره، وما يحدث إذا لم يرد.',
    page: () => <ConfirmationMessagesPage />,
  },
  {
    id: 'calls',
    group: 'الطلبات',
    label: 'المكالمات والطلبات المشكوك فيها',
    icon: ShieldAlert,
    about: 'الطلبات التي تحتاج مكالمة أو مراجعة قبل تأكيدها.',
    page: () => <CallsPage />,
  },
  // قوالب رسائل واتساب
  {
    id: 'templates',
    group: 'قوالب رسائل واتساب',
    label: 'قوالب التأكيد والدفع',
    icon: MessageSquareText,
    about: 'نص كل رسالة ومراجعة Meta لها.',
    page: () => <WATemplatesCards groups={['confirm', 'payment']} />,
  },
  {
    id: 'templates-status',
    group: 'قوالب رسائل واتساب',
    label: 'قوالب حالة الطلب',
    icon: PackageCheck,
    about: 'رسائل الشحن والتسليم والإلغاء.',
    page: () => <WATemplatesCards groups={['status']} />,
  },
  {
    id: 'templates-carts',
    group: 'قوالب رسائل واتساب',
    label: 'قوالب السلات المتروكة',
    icon: ShoppingBasket,
    about: 'رسائل استرجاع السلات ومراجعة Meta لها.',
    page: () => <WATemplatesCards groups={['carts']} />,
  },
  {
    id: 'templates-summary',
    group: 'قوالب رسائل واتساب',
    label: 'ملخص القوالب والأسعار',
    icon: ChartColumn,
    about: 'حالة كل الرسائل، وسعر الرسالة لدى Meta.',
    page: () => <WATemplatesCards />,
  },
  // العملاء والتسويق
  { id: 'customers', group: 'العملاء والتسويق', label: 'تقييم العملاء', icon: Star, about: 'متى يُعد العميل جيدًا أو موثوقًا أو كثير الرفض.', page: () => <CustomerSettings /> },
  {
    id: 'carts',
    group: 'العملاء والتسويق',
    label: 'رسائل السلات المتروكة',
    icon: ShoppingCart,
    about: 'رسائل الاسترجاع ومواعيدها ومن تصله.',
    page: () => <RecoveryMessagesCard />,
  },
  { id: 'social', group: 'العملاء والتسويق', label: 'فيسبوك وإنستجرام', icon: Share2, about: 'الصفحات التي تصل رسائلها إلى «رسائل العملاء».', page: () => <SocialCard /> },
  {
    id: 'comments',
    group: 'العملاء والتسويق',
    label: 'الرد على التعليقات',
    icon: MessagesSquare,
    about: 'رد تلقائي على تعليقات فيسبوك وإنستجرام.',
    page: () => <PostReplies general={<CommentReplyCard />} />,
  },
  // الإعلانات
  { id: 'platforms', group: 'الإعلانات', label: 'منصات الإعلانات', icon: Megaphone, about: 'ربط ميتا وتيك توك وجوجل وسناب شات.', page: () => <PlatformsPage /> },
  { id: 'catalog', group: 'الإعلانات', label: 'كتالوج المنتجات', icon: LayoutGrid, about: 'منتجات المتجر في منصات الإعلانات.', page: () => <CatalogPage /> },
  { id: 'events', group: 'الإعلانات', label: 'إرسال الأحداث', icon: Radio, about: 'ما يُرسل إلى منصات الإعلانات، ومتى يُحتسب الشراء.', page: () => <EventsSettings /> },
  { id: 'audiences', group: 'الإعلانات', label: 'الجماهير', icon: UsersRound, about: 'قوائم العملاء المرسلة إلى Meta.', page: () => <MetaAudiencesCard /> },
  // الفريق والحماية
  { id: 'team', group: 'الفريق والحماية', label: 'الفريق', icon: Users, about: 'أعضاء الفريق وصلاحياتهم وأداؤهم.', page: () => <TeamManagementPage /> },
  {
    id: 'manager-approval',
    group: 'الفريق والحماية',
    label: 'تطبيق المصادقة والموافقات',
    icon: ShieldCheck,
    about: 'كود الموافقة على العمليات الحساسة وسجلها.',
    page: () => <ManagerApprovalSettings />,
  },
  // الحساب
  { id: 'subscription', group: 'الحساب', label: 'الاشتراك والمدفوعات', icon: BadgeCheck, about: 'خطط الاشتراك ودفعه إلكترونيًا.', page: () => <SubscriptionPage /> },
  { id: 'profile', group: 'الحساب', label: 'بيانات الحساب', icon: UserRound, about: 'بيانات الحساب المسجل به الدخول.', page: () => <ProfileSettings />, open: 'all' },
  {
    id: 'device',
    group: 'الحساب',
    label: 'إعدادات هذا الجهاز',
    icon: Printer,
    about: 'مظهر اللوحة ومقاسات ورق الطباعة على هذا الجهاز.',
    page: () => <DeviceSettings />,
    open: 'all',
  },
];

/** The tabs the signed-in member may open. */
const mine = () => SETTINGS_TABS.filter((t) => currentUser()?.role === 'owner' || t.open === 'all' || t.open?.some((p) => can(p)));

/** The settings, one page at a time with an inner side navigation; the page comes from the address (/settings/<tab>). */
export const SettingsPage: React.FC<{ tab?: string }> = ({ tab }) => {
  // The authenticator tab opens with its content at once (no second entrance after loading).
  useEffect(() => {
    void prefetchApprovalStatus();
  }, []);
  const tabs = mine();
  const chosen = tabs.find((t) => t.id === tab);
  // A page this member may not open, or one that is gone: the list of what they can.
  if (tab && !chosen) return <Navigate to="/settings" replace />;
  const active = chosen ?? tabs[0];
  return (
    <SideTabs base="settings" tabs={tabs} active={active.id} chosen={!!chosen} label="كل الإعدادات">
      {active.page()}
    </SideTabs>
  );
};
