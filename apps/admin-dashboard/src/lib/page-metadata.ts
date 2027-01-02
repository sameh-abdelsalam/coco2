/** What the global header shows for a page. */
export interface PageMeta {
  title: string;
  description: string;
  /** Page id the header back button opens (sub-pages such as orders/new). */
  backTo?: string;
}

/** Header title, description and optional back target of every route, keyed by page id (such as "orders/new"). */
export const PAGE_METADATA: Record<string, PageMeta> = {
  returns: {
    title: 'المرتجعات والتوالف',
    description: 'حالات رفض الاستلام والمرتجع والاستبدال المسجّلة من صفحة الطلبات، بتكلفة الشحن ومبالغ العملاء.',
  },
  damaged: {
    title: 'المرتجعات والتوالف',
    description: 'القطع التالفة من المرتجعات والشحن والمخزن، وخسارتها وما حدث لها.',
  },
  'damaged/new': {
    title: 'تسجيل تالف',
    description: 'سجّل قطعًا تالفة من المخزن أو الشحن.',
    backTo: 'damaged',
  },
  'damaged/edit': {
    title: 'تعديل التالف',
    description: 'عدّل بيانات القطع التالفة وحالتها.',
    backTo: 'damaged',
  },
  notifications: {
    title: 'الإشعارات',
    description: 'كل ما حدث في متجرك، وما يحتاج تدخلك.',
  },
  settings: {
    title: 'الإعدادات',
    description: 'كل إعدادات المتجر في مكان واحد، الأهم أولًا.',
  },
  landing: {
    title: 'صفحات الهبوط',
    description: 'صفحة لكل منتج أو حملة، بتصميم حر ونموذج الطلب داخلها، على رابط متجرك.',
  },
  'landing/new': {
    title: 'صفحة هبوط جديدة',
    description: 'اكتب بيانات الصفحة واختر منتجها، ثم عاينها وانشرها.',
    backTo: 'design/landing',
  },
  'landing/edit': {
    title: 'تعديل صفحة الهبوط',
    description: 'عاين التعديل، ثم انشره ليراه العملاء.',
    backTo: 'design/landing',
  },
  design: {
    title: 'تصميم المتجر',
    description: 'شكل المتجر بالكامل، بالقوالب أو بأي أداة ذكاء اصطناعي، مع معاينة قبل النشر.',
  },
  'ads/performance': {
    title: 'أداء الإعلانات',
    description: 'أداء الحملات والمصروف والمرتجعات ومصادر الطلبات، محسوبة من الطلبات الفعلية.',
  },
  'ads/links': {
    title: 'روابط الحملات',
    description: 'روابط مختصرة لكل حملة، لمعرفة الحملة التي جاء منها كل طلب.',
  },
  'ads/events': {
    title: 'الأحداث والتتبع',
    description: 'الأحداث المرسلة إلى منصات الإعلانات وسلامة التتبع.',
  },
  collections: {
    title: 'إدارة التحصيلات',
    description: 'مبالغ طلبات الدفع عند الاستلام لدى شركات الشحن والمناديب حتى توريدها لك.',
  },
  'shipping/new': {
    title: 'إضافة شركة شحن',
    description: 'بياناتها وأسعارها وسياساتها وحسابها، في صفحة واحدة.',
    backTo: 'settings/shipping',
  },
  'shipping/app': {
    title: 'شركة الشحن',
    description: 'بياناتها وأسعارها وسياساتها وحسابها، وهل تُستخدم للطلبات الجديدة.',
    backTo: 'settings/shipping',
  },
  'customers/new': {
    title: 'إضافة عميل',
    description: 'أدخل بيانات تواصل العميل وعنوانه.',
    backTo: 'customers',
  },
  'customers/edit': {
    title: 'تعديل العميل',
    description: 'عدّل بيانات تواصل العميل وعنوانه، ثم احفظ التعديلات.',
    backTo: 'customers',
  },
  'team/new': {
    title: 'إضافة عضو للفريق',
    description: 'بياناته للدخول، ثم ما يستطيع فعله في المتجر.',
    backTo: 'settings/team',
  },
  'team/edit': {
    title: 'تعديل عضو الفريق',
    description: 'عدّل بياناته وصلاحياته، أو أوقفه، أو غيّر كلمة مروره.',
    backTo: 'settings/team',
  },
  'discounts/new': {
    title: 'إضافة كود خصم',
    description: 'يكتب العميل الكود في صفحة إتمام الطلب، ويُخصم من سعر المنتجات.',
    backTo: 'discounts',
  },
  'discounts/edit': {
    title: 'تعديل كود الخصم',
    description: 'عدّل قيمة الخصم وشروطه ومدته، ثم احفظ التعديلات.',
    backTo: 'discounts',
  },
  'categories/new': {
    title: 'إضافة فئة',
    description: 'أدخل اسم الفئة ورابطها وصورتها، وحدد هل تظهر في المتجر.',
    backTo: 'categories',
  },
  'categories/edit': {
    title: 'تعديل الفئة',
    description: 'عدّل بيانات الفئة. تغيير الاسم ينقل منتجاتها إلى الاسم الجديد.',
    backTo: 'categories',
  },
  'products/edit': {
    title: 'تعديل المنتج',
    description: 'عدّل بيانات المنتج وصوره ومتغيراته، ثم احفظ التعديلات.',
    backTo: 'products',
  },
  'orders/edit': {
    title: 'تعديل الطلب',
    description: 'عدّل بيانات العميل والمنتجات والدفع، ثم راجع الحساب واحفظ التعديلات.',
    backTo: 'orders',
  },
  'products/new': {
    title: 'إضافة منتج',
    description: 'أدخل بيانات المنتج ومتغيراته بأسعارها ومخزونها، ثم احفظ المنتج.',
    backTo: 'products',
  },
  'orders/details': {
    title: 'تفاصيل الطلب',
    description: 'كل ما يخص الطلب: المنتجات والدفع والشحن والعميل، وتغيير الحالات وسجل الحركات.',
    backTo: 'orders',
  },
  'products/details': {
    title: 'تفاصيل المنتج',
    description: 'كل ما يخص المنتج: الأسعار والمخزون لكل متغير، والصور، وصفحته في المتجر، وحركة المخزون.',
    backTo: 'products',
  },
  'customers/details': {
    title: 'تفاصيل العميل',
    description: 'كل ما يخص العميل: بيانات التواصل، وتقييمه، وطلباته.',
    backTo: 'customers',
  },
  'orders/new': {
    title: 'إنشاء طلب',
    description: 'أدخل بيانات العميل والمنتجات والدفع، ثم راجع الحساب واحفظ الطلب.',
    backTo: 'orders',
  },
  home: {
    title: 'الصفحة الرئيسية',
    description: 'متابعة التدفق اللحظي للطلبات، تأكيدات الواتساب، ومعدل التنفيذ والشحن.',
  },
  orders: {
    title: 'إدارة الطلبات',
    description: 'متابعة الطلبات وتأكيدها وشحنها، ومصادرها ونسب الاستلام.',
  },
  'abandoned-carts': {
    title: 'السلات المتروكة',
    description: 'تابع السلات التي لم تكتمل، واسترجعها برسائل واتساب تلقائية.',
  },
  'suspect-orders': {
    title: 'إدارة الطلبات',
    description: 'طلبات متجرك التي تحتاج نظرة قبل تأكيدها، مثل الطلب المكرر من نفس العميل.',
  },
  messages: {
    title: 'رسائل العملاء',
    description: 'رسائل العملاء من واتساب وماسنجر وإنستجرام في مكان واحد، والرد عليها.',
  },
  'messages/log': {
    title: 'رسائل العملاء',
    description: 'كل رسالة واتساب أرسلها المتجر للعملاء.',
  },
  'messages/channels': {
    title: 'الإعدادات',
    description: 'إكمال الربط مع Meta.',
  },
  products: {
    title: 'المنتجات',
    description: 'المنتجات وأسعارها ومتغيراتها ومخزونها.',
  },
  categories: {
    title: 'الفئات',
    description: 'فئات المنتجات وظهورها في المتجر.',
  },
  customers: {
    title: 'إدارة العملاء',
    description: 'بيانات العملاء ونسبة الاستلام وسجل مشترياتهم.',
  },
  discounts: {
    title: 'أكواد الخصم',
    description: 'أكواد الخصم وشروطها ومدتها.',
  },
};

/** Pages that have a real screen; every other route shows the placeholder card. */
export const BUILT_PAGES = [
  'home',
  'orders',
  'orders/new',
  'orders/edit',
  'orders/details',
  'products',
  'products/new',
  'products/edit',
  'products/details',
  'categories',
  'categories/new',
  'categories/edit',
  'customers',
  'customers/new',
  'customers/edit',
  'customers/details',
  'discounts',
  'discounts/new',
  'discounts/edit',
  'abandoned-carts',
  'suspect-orders',
  'messages',
  'messages/log',
  'messages/channels',
  'shipping/new',
  'shipping/app',
  'returns',
  'damaged',
  'damaged/new',
  'damaged/edit',
  'collections',
  'team/new',
  'team/edit',
  'notifications',
  'settings',
  'design',
  'landing',
  'landing/new',
  'landing/edit',
  'ads/performance',
  'ads/links',
  'ads/events',
];
