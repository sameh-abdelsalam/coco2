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
  settings: {
    title: 'الإعدادات',
    description: 'إعدادات المتجر وستايله وتتبع الإعلانات وتأكيد الطلبات.',
  },
  collections: {
    title: 'إدارة التحصيلات',
    description: 'أموال طلبات الدفع عند الاستلام لدى شركات الشحن والمناديب حتى توريدها لك.',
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
    description: 'متابعة وتأكيد كافة الطلبات، مصادر الحملات الإعلانية، ونسب الاستلام وبوالص الشحن.',
  },
  'abandoned-carts': {
    title: 'السلات المتروكة',
    description: 'تابع السلات التي لم تكتمل، واسترجعها برسائل واتساب تلقائية.',
  },
  products: {
    title: 'إدارة المنتجات',
    description: 'متابعة المخزون، الأسعار، والمتغيرات في كافة المستودعات.',
  },
  categories: {
    title: 'إدارة الفئات',
    description: 'تنظيم تصنيفات الكتالوج والأقسام الرئيسية والفرعية.',
  },
  customers: {
    title: 'إدارة العملاء',
    description: 'بيانات العملاء، القيمة الدائمة للعميل، وسجل المشتريات التراكمي.',
  },
  discounts: {
    title: 'أكواد الخصم',
    description: 'إنشاء حملات الخصم، الكوبونات الترويجية، والعروض التنافسية.',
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
export const BUILT_PAGES = ['home', 'orders', 'orders/new', 'orders/edit', 'orders/details', 'products', 'products/new', 'products/edit', 'categories', 'categories/new', 'categories/edit', 'customers', 'customers/new', 'customers/edit', 'discounts', 'discounts/new', 'discounts/edit', 'payments', 'payments/app', 'abandoned-carts', 'shipping', 'shipping/app', 'returns', 'damaged', 'damaged/new', 'damaged/edit', 'collections', 'team', 'team/new', 'team/edit', 'settings'];
