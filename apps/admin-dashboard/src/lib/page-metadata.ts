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
    title: 'إدارة المرتجعات',
    description: 'حالات رفض الاستلام والمرتجع والاستبدال المسجّلة من صفحة الطلبات، بتكلفة الشحن ومبالغ العملاء.',
  },
  damaged: {
    title: 'إدارة التوالف',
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
  setup: {
    title: 'تجهيز المتجر',
    description: 'كل إعدادات متجرك خطوة بخطوة، من الأهم إلى الأقل أهمية.',
  },
  settings: {
    title: 'الإعدادات',
    description: 'إعدادات المتجر والطلبات والدفع والبيانات الشخصية.',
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
  'ads/platforms': {
    title: 'ربط القنوات',
    description: 'انتقل ربط منصات الإعلانات إلى «ربط القنوات».',
  },
  'ads/audiences': {
    title: 'الجماهير والكتالوج',
    description: 'قوائم العملاء في Meta، وكتالوج المنتجات، وملف المنتجات للمنصات.',
  },
  'ads/events': {
    title: 'الأحداث والتتبع',
    description: 'الأحداث المرسلة إلى منصات الإعلانات وسلامة التتبع.',
  },
  'ads/settings': {
    title: 'إعدادات الإعلانات',
    description: 'ما يُرسل إلى منصات الإعلانات، ومتى يُحتسب الشراء.',
  },
  collections: {
    title: 'إدارة التحصيلات',
    description: 'مبالغ طلبات الدفع عند الاستلام لدى شركات الشحن والمناديب حتى توريدها لك.',
  },
  'shipping/app': {
    title: 'إعدادات طريقة الشحن',
    description: 'اضبط طريقة الشحن وحدد هل تُستخدم لشحن الطلبات الجديدة.',
    backTo: 'shipping',
  },
  'payments/app': {
    title: 'إعدادات طريقة الدفع',
    description: 'اضبط طريقة الدفع وحدد هل تظهر لعملائك في صفحة الدفع.',
    backTo: 'payments',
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
  team: {
    title: 'إدارة الفريق',
    description: 'أعضاء الفريق وصلاحياتهم وأداؤهم.',
  },
  'team/new': {
    title: 'إضافة عضو للفريق',
    description: 'بياناته للدخول، ثم ما يستطيع فعله في المتجر.',
    backTo: 'team',
  },
  'team/edit': {
    title: 'تعديل عضو الفريق',
    description: 'عدّل بياناته وصلاحياته، أو أوقفه، أو غيّر كلمة مروره.',
    backTo: 'team',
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
    title: 'الطلبات المشكوك فيها',
    description: 'طلبات متجرك التي تحتاج نظرة قبل تأكيدها، مثل الطلب المكرر من نفس العميل.',
  },
  confirmation: {
    title: 'تأكيد الطلبات',
    description: 'ربط رقم واتساب رسمي عبر Meta لتأكيد الطلبات.',
  },
  'confirmation/quick': {
    title: 'تأكيد الطلبات',
    description: 'ربط رقم واتساب رسمي عبر Meta لتأكيد الطلبات.',
  },
  'confirmation/official': {
    title: 'تأكيد الطلبات',
    description: 'ربط رقم واتساب رسمي عبر Meta لتأكيد الطلبات.',
  },
  'confirmation/settings': {
    title: 'تأكيد الطلبات',
    description: 'إرسال رسائل التأكيد وقواعده والتذكير والدفع المقدم وسجل الإرسال.',
  },
  'confirmation/templates': {
    title: 'تأكيد الطلبات',
    description: 'رسائل العميل على واتساب ومراجعة Meta لكل رسالة.',
  },
  messages: {
    title: 'رسائل العملاء',
    description: 'رسائل العملاء من واتساب وماسنجر وإنستجرام في مكان واحد، والرد عليها.',
  },
  channels: {
    title: 'ربط القنوات',
    description: 'كل ما يُربط بالمتجر في مكان واحد: واتساب، فيسبوك وإنستجرام، ومنصات الإعلانات.',
  },
  'messages/channels': {
    title: 'ربط القنوات',
    description: 'كل ما يُربط بالمتجر في مكان واحد: واتساب، فيسبوك وإنستجرام، ومنصات الإعلانات.',
  },
  'messages/auto-reply': {
    title: 'رسائل العملاء',
    description: 'ردود تلقائية على تعليقات فيسبوك وإنستجرام ومنشوراتهما.',
  },
  products: {
    title: 'المنتجات والفئات',
    description: 'المنتجات وأسعارها ومتغيراتها ومخزونها.',
  },
  categories: {
    title: 'المنتجات والفئات',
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
  payments: {
    title: 'إدارة الدفع',
    description: 'ثبّت طرق الدفع التي تريدها لمتجرك، ثم اضبط إعدادات كل طريقة.',
  },
  shipping: {
    title: 'إدارة الشحن',
    description: 'ثبّت طريقة الشحن التي تناسبك: مناديبك، أو شركة خاصة، أو شركة شحن مربوطة.',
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
  'payments',
  'payments/app',
  'abandoned-carts',
  'suspect-orders',
  'confirmation',
  'confirmation/quick',
  'confirmation/official',
  'confirmation/settings',
  'confirmation/templates',
  'channels',
  'messages',
  'messages/channels',
  'messages/auto-reply',
  'shipping',
  'shipping/app',
  'returns',
  'damaged',
  'damaged/new',
  'damaged/edit',
  'collections',
  'team',
  'team/new',
  'team/edit',
  'notifications',
  'settings',
  'setup',
  'design',
  'landing',
  'landing/new',
  'landing/edit',
  'ads/performance',
  'ads/links',
  'ads/platforms',
  'ads/audiences',
  'ads/events',
  'ads/settings',
];
