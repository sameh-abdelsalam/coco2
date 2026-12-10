// Every text and link on the CoCo Orders intro site. Copy is Modern Standard Arabic, English digits only,
// and describes only what CoCo Orders does today.
import type { ComponentType } from 'react';
import {
  Banknote,
  BarChart3,
  CreditCard,
  Globe,
  Megaphone,
  Package,
  Printer,
  RotateCcw,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Store,
  Truck,
  UserCheck,
  Users,
} from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';

export const LINKS = {
  login: 'https://dashboard.cocoorders.com/',
  signup: 'https://dashboard.cocoorders.com/?signup=1',
  whatsapp: 'https://wa.me/201035036657',
  phone: '+20 103 503 6657',
  facebook: 'https://www.facebook.com/CocoOrders',
  email: 'info@cocoorders.com',
  site: 'cocoorders.com',
};

export type Feature = {
  icon: ComponentType<{ className?: string; size?: number }>;
  title: string;
  description: string;
  whatsapp?: boolean;
};

export const highlights: Feature[] = [
  {
    icon: Store,
    title: 'من الطلب حتى التسليم في مكان واحد',
    description: 'المتجر والطلبات والتأكيد والتحويلات والشحن والمرتجعات في لوحة واحدة، فلا تحتاج إلى جداول أو برامج متفرقة.',
  },
  {
    icon: SiWhatsapp,
    whatsapp: true,
    title: 'تأكيد ودفع يعملان تلقائيًا',
    description: 'يؤكد العميل طلبه برد رقم واحد على واتساب، وتُطابق تحويلات المحافظ مع الطلبات دون مراجعة يدوية.',
  },
  {
    icon: Banknote,
    title: 'لكل طلب حساب واضح',
    description: 'سجل لكل مبلغ في الطلب: ما تم تحصيله، وما هو مستحق، وما تم رده للعميل، وما تحصله شركة الشحن.',
  },
];

// The features section in groups (owner, 2026-12-04: from the marketing message, short and general).
export type FeatureGroup = { title: string; features: Feature[] };

export const featureGroups: FeatureGroup[] = [
  {
    title: 'متجرك',
    features: [
      { icon: Store, title: 'متجر جاهز باسمك', description: 'متجر كامل باحترافية، دون مبرمج أو مصمم، ومع أي باقة سنوية يجهز فريقنا تصميمه لك.' },
      { icon: Globe, title: 'دومينك أو موقعك الحالي', description: 'اربط متجرك بدومين خاص بك، أو اربط موقعك الحالي لتصل طلباته إلى اللوحة نفسها.' },
      { icon: Package, title: 'المنتجات والمخزون', description: 'منتجات بمتغيرات وأقسام، ومخزون مضبوط دائمًا مع كل طلب وكل مرتجع.' },
    ],
  },
  {
    title: 'التأكيد والدفع',
    features: [
      {
        icon: SiWhatsapp,
        whatsapp: true,
        title: 'واتساب رسمي من Meta',
        description: 'ربط رقم متجرك بالطريقة الرسمية المعتمدة من Meta، ويبقى الرقم على تطبيق واتساب للأعمال، وتُؤكد الطلبات تلقائيًا دون مكالمات.',
      },
      {
        icon: CreditCard,
        title: 'الدفع بحلين',
        description: 'تحويل مباشر عبر فودافون كاش وانستا باي دون عمولة وسيط، أو بوابات دفع رسمية بالبطاقات والمحافظ، مع الدفع عند الاستلام والعربون.',
      },
      { icon: Smartphone, title: 'CoCo Pay', description: 'تطبيق يتحقق من كل تحويل تلقائيًا، فلا يمر تحويل مزيف أو صورة شاشة معدلة.' },
    ],
  },
  {
    title: 'الشحن والتشغيل',
    features: [
      {
        icon: Truck,
        title: 'الشحن بالطريقة التي تناسبك',
        description: 'مندوبوك، أو أي شركة شحن تتعامل معها، أو ربط مباشر مع بوسطة وأرامكس ومايلرز وشيب بلو وتوربو، أو أي شركة تحتاجها.',
      },
      { icon: Printer, title: 'البوالص بضغطة', description: 'بوالص وكشوف مندوبين جاهزة للطباعة على أي مقاس ورق.' },
      { icon: RotateCcw, title: 'المرتجعات دون عناء', description: 'رفض واسترجاع واستبدال منظم، وكل مبلغ متابع حتى يصل إليك.' },
    ],
  },
  {
    title: 'النمو',
    features: [
      { icon: UserCheck, title: 'اعرف عميلك قبل الشحن', description: 'تقييم لكل عميل من تاريخه معك، لتقليل الرفض والمرتجعات.' },
      { icon: ShoppingCart, title: 'استرجاع السلات المتروكة', description: 'رسائل تذكير تلقائية تعيد إليك مبيعات كانت ستضيع.' },
      { icon: Megaphone, title: 'اعرف نتيجة إعلانك', description: 'ربط مع Meta وTikTok وSnapchat وGoogle، وقياس دقيق لنتيجة كل حملة.' },
    ],
  },
  {
    title: 'الإدارة والأمان',
    features: [
      { icon: Users, title: 'فريقك يعمل وأنت مطمئن', description: 'صلاحيات لكل موظف، وكل عملية حساسة تحتاج موافقتك.' },
      { icon: BarChart3, title: 'تقارير واضحة', description: 'المبيعات والأرباح والتحصيلات في مكان واحد، وكل ما ينتظر قرارك في قائمة واحدة.' },
      { icon: ShieldCheck, title: 'بياناتك في أمان', description: 'حماية كاملة ونسخ احتياطي يومي، ولا تُباع أي بيانات.' },
    ],
  },
];

export type Faq = { question: string; answer: string };

export const faqs: Faq[] = [
  {
    question: 'ما هي CoCo Orders؟',
    answer: 'منصة للتجار في مصر تجمع المتجر الإلكتروني وإدارة الطلبات في مكان واحد: التأكيد على واتساب، ومطابقة التحويلات، والشحن، والمرتجعات، وحساب المبالغ.',
  },
  {
    question: 'كيف أبدأ؟',
    answer: 'أنشئ حسابًا من زر «افتح متجرك الآن»، وسيصلك رمز التسجيل على بريدك الإلكتروني، ثم أضف منتجاتك وابدأ استقبال الطلبات على رابط متجرك.',
  },
  {
    question: 'كيف يعمل تأكيد الطلبات على واتساب؟',
    answer: 'بعد ربط رقم واتساب المتجر تُرسل لكل عميل رسالة بتفاصيل طلبه، ويضغط زر تأكيد الطلب أو إلغاء الطلب، فيُؤكد الطلب أو يُلغى تلقائيًا.',
  },
  {
    question: 'كيف تُطابق التحويلات مع الطلبات؟',
    answer: 'يعمل تطبيق CoCo Pay على هاتف Android الذي تصله رسائل المحفظة، ويطابق كل تحويل مع الطلب برقم العملية والمبلغ نفسه. ولا يُؤكد أي تحويل بصورة الشاشة وحدها.',
  },
  {
    question: 'ما طرق الدفع المتاحة لدفع الاشتراك ولعملائي؟',
    answer:
      'يمكنك سداد اشتراك متجرك إلكترونيًا عبر بوابة إيزي كاش بالبطاقات البنكية (فيزا، ماستركارد، ميزة) والمحافظ الإلكترونية وانستا باي. ولعملاء متجرك: الدفع عند الاستلام، أو تحويل كامل أو جزئي عبر فودافون كاش وانستا باي.',
  },
  {
    question: 'ما أسعار الخطط؟',
    answer:
      'ثلاث باقات بكل المميزات: 3 شهور بسعر 3,900 ج.م، و6 شهور + شهر هدية بسعر 7,500 ج.م، و9 شهور + 3 شهور هدية بسعر 10,000 ج.م. مع تجربة مجانية 7 أيام وبلا عمولة على الطلبات.',
  },
  {
    question: 'هل بيانات متجري آمنة؟',
    answer: 'الاتصال بالمنصة مشفر، وتُؤخذ نسخة احتياطية يومية مشفرة من قاعدة البيانات، ولا تُباع البيانات ولا تُستخدم للإعلانات.',
  },
];
