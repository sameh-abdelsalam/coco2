// Every text and link on the koko intro site. Copy is Modern Standard Arabic, English digits only,
// and describes only what koko does today.
import type { ComponentType } from "react";
import {
  AlertTriangle,
  Banknote,
  DatabaseBackup,
  Megaphone,
  Package,
  Printer,
  RotateCcw,
  ShieldCheck,
  ShoppingCart,
  Store,
  Truck,
  Wallet,
} from "lucide-react";
import { SiWhatsapp } from "react-icons/si";

export const LINKS = {
  login: "https://dashboard.cocoorders.com/",
  signup: "https://dashboard.cocoorders.com/?signup=1",
  whatsapp: "https://wa.me/201035036657",
  phone: "+20 103 503 6657",
  facebook: "https://www.facebook.com/CocoOrders",
  email: "info@cocoorders.com",
  site: "cocoorders.com",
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
    title: "من الطلب حتى التسليم في مكان واحد",
    description:
      "المتجر والطلبات والتأكيد والتحويلات والشحن والمرتجعات في لوحة واحدة، فلا تحتاج إلى جداول أو برامج متفرقة.",
  },
  {
    icon: SiWhatsapp,
    whatsapp: true,
    title: "تأكيد ودفع يعملان تلقائيًا",
    description:
      "يؤكد العميل طلبه برد رقم واحد على واتساب، وتُطابق تحويلات المحافظ مع الطلبات دون مراجعة يدوية.",
  },
  {
    icon: Banknote,
    title: "لكل طلب حساب واضح",
    description:
      "سجل لكل مبلغ في الطلب: ما تم تحصيله، وما هو مستحق، وما تم رده للعميل، وما تحصله شركة الشحن.",
  },
];

export const features: Feature[] = [
  {
    icon: Store,
    title: "متجر جاهز باسمك",
    description:
      "متجر كامل على رابط cocoorders.com/store/اسم-متجرك بمنتجاتك وأقسامك وأسعارك وأكواد الخصم.",
  },
  {
    icon: SiWhatsapp,
    whatsapp: true,
    title: "تأكيد الطلبات على واتساب",
    description:
      "تُرسل رسالة تأكيد للعميل من رقم متجرك، ويرد برقم واحد لتأكيد الطلب أو إلغائه، فتتغير حالة الطلب تلقائيًا.",
  },
  {
    icon: Wallet,
    title: "مطابقة تحويلات المحافظ",
    description:
      "تطبيق koko Pay يقرأ رسائل التحويل على هاتفك ويطابق كل تحويل مع طلبه برقم العملية والمبلغ نفسه، ولا تكفي صورة الشاشة وحدها.",
  },
  {
    icon: Banknote,
    title: "طرق الدفع",
    description:
      "الدفع عند الاستلام، أو تحويل كامل، أو الدفع الجزئي والباقي عند الاستلام، عبر فودافون كاش وانستا باي.",
  },
  {
    icon: Truck,
    title: "شركات الشحن والتحصيلات",
    description:
      "شركات الشحن والمندوبون، وأسعار الشحن لكل محافظة، ومتابعة المبالغ التي تحصلها شركة الشحن حتى تصل إليك.",
  },
  {
    icon: Printer,
    title: "طباعة البوالص",
    description:
      "بوالص الشحن وكشف المندوب على الورق الحراري أو A4 أو A5 أو A6، مع الباركود ورمز QR لكل طلب.",
  },
  {
    icon: RotateCcw,
    title: "الرفض والاسترجاع والاستبدال",
    description:
      "تسجيل كل حالة خطوة بخطوة، وتعود القطع إلى المخزون عند استلامها، وتُنقل القطع التالفة إلى قسم مستقل.",
  },
  {
    icon: Package,
    title: "المنتجات والمخزون",
    description:
      "منتجات بمتغيرات وأقسام، ويُخصم المخزون ويعود تلقائيًا مع كل طلب وكل مرتجع.",
  },
  {
    icon: ShoppingCart,
    title: "استرجاع السلات المتروكة",
    description:
      "رسائل تذكير للعملاء الذين تركوا السلة، مع رابط يعيد السلة كما كانت ليكمل العميل الطلب.",
  },
  {
    icon: Megaphone,
    title: "تتبع الإعلانات",
    description:
      "إرسال أحداث الشراء من الخادم إلى Meta وTikTok وSnapchat وGoogle Analytics لقياس نتائج الإعلانات بدقة.",
  },
  {
    icon: ShieldCheck,
    title: "فريق العمل وموافقة المدير",
    description:
      "حسابات للموظفين، والعمليات الحساسة مثل رد المبلغ والحذف تحتاج رمز موافقة من تطبيق المصادقة لدى المدير.",
  },
  {
    icon: AlertTriangle,
    title: "ما يحتاج تدخلك",
    description:
      "كل طلب أو مرتجع أو تحصيل ينتظر قرارًا يظهر في قائمة واحدة مع سبب واضح.",
  },
  {
    icon: DatabaseBackup,
    title: "بياناتك محفوظة",
    description:
      "اتصال مشفر، ونسخة احتياطية يومية مشفرة لقاعدة البيانات، ولا تُباع أي بيانات.",
  },
];

export type Faq = { question: string; answer: string };

export const faqs: Faq[] = [
  {
    question: "ما هي CoCo Orders؟",
    answer:
      "منصة للتجار في مصر تجمع المتجر الإلكتروني وإدارة الطلبات في مكان واحد: التأكيد على واتساب، ومطابقة التحويلات، والشحن، والمرتجعات، وحساب المبالغ.",
  },
  {
    question: "كيف أبدأ؟",
    answer:
      "أنشئ حسابًا من زر «افتح متجرك الآن»، وسيصلك رمز التسجيل على بريدك الإلكتروني، ثم أضف منتجاتك وابدأ استقبال الطلبات على رابط متجرك.",
  },
  {
    question: "كيف يعمل تأكيد الطلبات على واتساب؟",
    answer:
      "بعد ربط رقم واتساب المتجر تُرسل لكل عميل رسالة بتفاصيل طلبه، ويرد برقم من الخيارات المعروضة، فيُؤكد الطلب أو يُلغى تلقائيًا.",
  },
  {
    question: "كيف تُطابق التحويلات مع الطلبات؟",
    answer:
      "يعمل تطبيق koko Pay على هاتف Android الذي تصله رسائل المحفظة، ويطابق كل تحويل مع الطلب برقم العملية والمبلغ نفسه. ولا يُؤكد أي تحويل بصورة الشاشة وحدها.",
  },
  {
    question: "ما طرق الدفع المتاحة لدفع الاشتراك ولعملائي؟",
    answer:
      "يمكنك سداد اشتراك متجرك إلكترونيًا عبر بوابة إيزي كاش بالبطاقات البنكية (فيزا، ماستركارد، ميزة) والمحافظ الإلكترونية وانستا باي. ولعملاء متجرك: الدفع عند الاستلام، أو تحويل كامل أو جزئي عبر فودافون كاش وانستا باي.",
  },
  {
    question: "ما أسعار الخطط؟",
    answer:
      "تبدأ الخطط من 290 ج.م شهريًا للباقة الأساسية، و590 ج.م شهريًا لباقة النمو، و990 ج.م شهريًا لباقة الشركات، مع ضمان استرداد المبلغ لمدة 14 يومًا.",
  },
  {
    question: "هل بيانات متجري آمنة؟",
    answer:
      "الاتصال بالمنصة مشفر، وتُؤخذ نسخة احتياطية يومية مشفرة من قاعدة البيانات، ولا تُباع البيانات ولا تُستخدم للإعلانات.",
  },
];
