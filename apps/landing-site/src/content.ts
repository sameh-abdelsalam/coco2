// Every text and link on the CoCo Orders intro site. Copy is Egyptian colloquial Arabic (owner, 2026-12-13) and plain English, English digits only,
// and describes only what CoCo Orders does today.
import type { ComponentType } from 'react';
import type { T } from './i18n';
import {
  BadgeCheck,
  Ban,
  BarChart3,
  Bell,
  BellRing,
  CalendarCheck,
  ClipboardPlus,
  CreditCard,
  FileChartColumn,
  FileSpreadsheet,
  Gift,
  Globe,
  HandCoins,
  History,
  KeyRound,
  LayoutTemplate,
  Link,
  Link2,
  Mail,
  Megaphone,
  MessageSquareReply,
  MessagesSquare,
  Package,
  PackageX,
  Printer,
  RotateCcw,
  Settings2,
  Share2,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Store,
  Target,
  TicketPercent,
  TrendingUp,
  Truck,
  UserCheck,
  Users,
  Wallet,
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
  title: T;
  description: T;
  whatsapp?: boolean;
};

// Marketing copy for the Egyptian merchant (owner, 2026-12-13): Arabic in polite, clear Egyptian colloquial (no street words), English plain.
/** How an order moves, from the store to the merchant's account. */
export const steps: Feature[] = [
  {
    icon: ShoppingCart,
    title: { ar: 'العميل يطلب', en: 'The customer orders' },
    description: {
      ar: 'يختار المنتج من متجرك، ويكتب بياناته، ويحدد طريقة الدفع',
      en: 'They pick a product in your store, enter their details and choose how to pay',
    },
  },
  {
    icon: SiWhatsapp,
    whatsapp: true,
    title: { ar: 'الطلب يتأكد', en: 'The order is confirmed' },
    description: {
      ar: 'العميل يأكد من رسالة واتساب، ولو حوّل المبلغ يتطابق التحويل مع طلبه تلقائيًا',
      en: 'They confirm from a WhatsApp message, and a transfer is matched to its order automatically',
    },
  },
  {
    icon: Truck,
    title: { ar: 'تشحن الطلب', en: 'You ship it' },
    description: {
      ar: 'تطبع البوليصة وتسلّم الطلب لشركة الشحن، والعميل توصله رسالة إن طلبه خرج',
      en: 'Print the waybill, hand the order to the carrier, and the customer is told it is on the way',
    },
  },
  {
    icon: TrendingUp,
    title: { ar: 'تستلم وتعرف ربحك', en: 'You get paid and see your profit' },
    description: {
      ar: 'تتابع المبلغ لحد ما يوصلك من شركة الشحن، وتشوف صافي ربحك بعد كل المصاريف',
      en: 'Follow the amount until the carrier pays you, and see your net profit after all costs',
    },
  },
];

export type FeatureGroup = { icon: Feature['icon']; title: T; features: Feature[] };

// Six features a group: two full rows beside the group's title card (Features.tsx).
export const featureGroups: FeatureGroup[] = [
  {
    icon: Store,
    title: { ar: 'متجرك الإلكتروني', en: 'Your online store' },
    features: [
      {
        icon: Sparkles,
        title: { ar: 'تصميم احترافي لمتجرك', en: 'A professional store design' },
        description: {
          ar: 'فريقنا يسلمك متجرك جاهز بالشكل اللي تحبه، هدية مع أي باقة، وتقدر تعدل التصميم بالذكاء الاصطناعي',
          en: 'Our team hands you a store ready in the style you like, a gift with any plan, and you can change the design with AI',
        },
      },
      {
        icon: LayoutTemplate,
        title: { ar: 'صفحات هبوط لإعلاناتك', en: 'Landing pages for your ads' },
        description: {
          ar: 'صفحة مخصوصة لكل منتج أو عرض، توصل العميل للطلب مباشرة',
          en: 'A dedicated page for each product or offer that takes the customer straight to ordering',
        },
      },
      {
        icon: Globe,
        title: { ar: 'دومين باسم متجرك', en: 'A domain in your store name' },
        description: {
          ar: 'اربط الدومين الخاص بك، ومتجرك يفتح باسمك ويكون جاهز للظهور في بحث جوجل',
          en: 'Connect your own domain, so your store opens under your name and is ready for Google search',
        },
      },
      {
        icon: Package,
        title: { ar: 'منتجات ومخزون منظم', en: 'Organized products and stock' },
        description: {
          ar: 'مقاسات وألوان وأقسام، والمخزون يتحدث تلقائيًا مع كل طلب مؤكد وكل مرتجع سليم',
          en: 'Sizes, colors and categories, with stock that updates automatically on every confirmed order and sound return',
        },
      },
      {
        icon: FileSpreadsheet,
        title: { ar: 'انقل متجرك بسهولة', en: 'Move your store easily' },
        description: {
          ar: 'استورد طلباتك ومنتجاتك بصورها من ملف، وروابطك القديمة تفتح صفحاتها الجديدة على نفس الدومين',
          en: 'Import your orders, and your products with their pictures, from a file, and your old links open their new pages on the same domain',
        },
      },
      {
        icon: Link2,
        title: { ar: 'موقعك برمجة خاصة؟', en: 'A custom-built website?' },
        description: {
          ar: 'اربطه بلوحة التحكم عن طريق مبرمج موقعك، واستفيد بمميزاتنا وموقعك زي ما هو',
          en: 'Your developer connects it to our dashboard, and you use our features while your website stays as it is',
        },
      },
    ],
  },
  {
    icon: BadgeCheck,
    title: { ar: 'التأكيد والدفع', en: 'Confirmation and payment' },
    features: [
      {
        icon: SiWhatsapp,
        whatsapp: true,
        title: { ar: 'تأكيد بواتساب الرسمي', en: 'Official WhatsApp confirmation' },
        description: {
          ar: 'اربط رقم متجرك بالطريقة الرسمية من Meta، وكمّل استخدامه عادي من تطبيق واتساب للأعمال',
          en: 'Connect your store number the official Meta way and keep using it in the WhatsApp Business app',
        },
      },
      {
        icon: BellRing,
        title: { ar: 'متابعة تلقائية للعميل', en: 'Automatic customer updates' },
        description: {
          ar: 'تذكير لو العميل ما ردش، ورسالة لما الطلب يتأكد ويتشحن ويتسلم',
          en: 'A reminder if the customer has not replied, and a message when the order is confirmed, shipped and delivered',
        },
      },
      {
        icon: CreditCard,
        title: { ar: 'طرق دفع تناسب عملاءك', en: 'Payment that suits your customers' },
        description: {
          ar: 'الدفع عند الاستلام، أو تحويل على فودافون كاش وانستا باي يوصل لحسابك مباشرة',
          en: 'Cash on delivery, or a Vodafone Cash or InstaPay transfer straight to your account',
        },
      },
      {
        icon: HandCoins,
        title: { ar: 'عربون قبل الشحن', en: 'A deposit before shipping' },
        description: {
          ar: 'اطلب جزء من المبلغ مقدمًا والباقي عند الاستلام، وقلل الطلبات المرفوضة',
          en: 'Ask for part of the amount in advance and the rest on delivery, and cut refused orders',
        },
      },
      {
        icon: Smartphone,
        title: { ar: 'مطابقة تلقائية للتحويلات', en: 'Automatic transfer matching' },
        description: {
          ar: 'تطبيق كوكو باي يقرأ رسالة المحفظة على موبايلك ويطابقها مع الطلب، فتتأكد إن المبلغ وصل فعلًا',
          en: 'The CoCo Pay app reads the wallet message on your phone and matches it to the order, so you know the amount really arrived',
        },
      },
      {
        icon: Link,
        title: { ar: 'لينك دفع لكل طلب', en: 'A payment link for every order' },
        description: {
          ar: 'العميل يفتح اللينك ويشوف المبلغ ورقم التحويل، ويتابع حالة الدفع لحظة بلحظة',
          en: 'The customer opens the link, sees the amount and the number to transfer to, and follows the payment live',
        },
      },
    ],
  },
  {
    icon: Truck,
    title: { ar: 'الشحن والمرتجعات', en: 'Shipping and returns' },
    features: [
      {
        icon: Truck,
        title: { ar: 'شركات الشحن اللي تختارها', en: 'The carriers you choose' },
        description: {
          ar: 'ضيف شركات الشحن اللي بتتعامل معاها، وحدد سعر كل محافظة ومدة التوصيل',
          en: 'Add the carriers you work with and set the price and delivery time for each governorate',
        },
      },
      {
        icon: Printer,
        title: { ar: 'بوالص جاهزة للطباعة', en: 'Waybills ready to print' },
        description: {
          ar: 'اطبع بوالص الطلبات وكشف التسليم بضغطة واحدة، وعلى مقاس الورق المناسب لك',
          en: 'Print waybills and the handover sheet in one click, on the paper size that suits you',
        },
      },
      {
        icon: Wallet,
        title: { ar: 'حساب شركة الشحن', en: 'Your carrier account' },
        description: {
          ar: 'اعرف المبالغ اللي عند كل شركة، ومصاريف الشحن، واللي وصلك منها',
          en: 'See what each carrier holds, the shipping costs and what has been paid to you',
        },
      },
      {
        icon: RotateCcw,
        title: { ar: 'مرتجع واستبدال بخطوات واضحة', en: 'Clear returns and exchanges' },
        description: {
          ar: 'سجل المرتجع أو الاستبدال، والمنصة تحسب فرق السعر ومصاريف الشحن',
          en: 'Record a return or an exchange and the platform works out the price difference and shipping costs',
        },
      },
      {
        icon: PackageX,
        title: { ar: 'متابعة المنتجات التالفة', en: 'Damaged goods tracking' },
        description: {
          ar: 'كل منتج تالف متسجل بسببه وتكلفته، فتعرف خسارتك الفعلية',
          en: 'Every damaged item is recorded with its reason and cost, so you know your actual loss',
        },
      },
      {
        icon: History,
        title: { ar: 'سجل كامل لكل طلب', en: 'A full history for every order' },
        description: {
          ar: 'كل خطوة ومبلغ في الطلب متسجلين بالوقت واسم الموظف اللي نفذها',
          en: 'Every step and amount is recorded with its time and the employee who did it',
        },
      },
    ],
  },
  {
    icon: MessagesSquare,
    title: { ar: 'الرسائل والمبيعات', en: 'Messages and sales' },
    features: [
      {
        icon: MessagesSquare,
        title: { ar: 'كل المحادثات في مكان واحد', en: 'Every chat in one place' },
        description: {
          ar: 'رد على رسائل واتساب وماسنجر وانستجرام من شاشة واحدة',
          en: 'Answer WhatsApp, Messenger and Instagram messages from one screen',
        },
      },
      {
        icon: MessageSquareReply,
        title: { ar: 'رد تلقائي على التعليقات', en: 'Automatic comment replies' },
        description: {
          ar: 'العميل يسأل عن السعر في تعليق، ويوصله ردك تلقائيًا، وتقدر تخصص رد لكل منشور',
          en: 'A customer asks for the price in a comment and gets your reply automatically, with a custom reply for any post',
        },
      },
      {
        icon: ClipboardPlus,
        title: { ar: 'حوّل المحادثة لطلب', en: 'Turn a chat into an order' },
        description: {
          ar: 'سجل الطلب من داخل المحادثة، واسم العميل ورقمه يتكتبوا تلقائيًا',
          en: 'Create the order from inside the chat with the customer name and number filled in',
        },
      },
      {
        icon: ShoppingCart,
        title: { ar: 'استرجاع السلات المتروكة', en: 'Abandoned cart recovery' },
        description: {
          ar: 'العميل اختار منتجاته وما كملش الطلب؟ توصله رسالة تذكير ترجعه لنفس السلة',
          en: 'A customer chose products but did not finish? A reminder takes them back to the same cart',
        },
      },
      {
        icon: TicketPercent,
        title: { ar: 'أكواد خصم', en: 'Discount codes' },
        description: {
          ar: 'خصم بنسبة أو بمبلغ ثابت، بمدة وحد أدنى وعدد استخدامات تحددهم انت',
          en: 'A percentage or fixed discount, with the period, minimum and number of uses you set',
        },
      },
      {
        icon: Mail,
        title: { ar: 'قائمة بريدية لعملائك', en: 'A customer mailing list' },
        description: {
          ar: 'اجمع إيميلات المهتمين بمتجرك في قائمة واحدة جاهزة لعروضك الجديدة',
          en: 'Collect the emails of people interested in your store in one list, ready for your new offers',
        },
      },
    ],
  },
  {
    icon: Megaphone,
    title: { ar: 'الإعلانات والأرباح', en: 'Ads and profit' },
    features: [
      {
        icon: Megaphone,
        title: { ar: 'ربط منصات الإعلانات', en: 'Connected ad platforms' },
        description: {
          ar: 'اربط متجرك مع Meta وتيك توك وسناب شات وجوجل، وتوصلهم بيانات الشراء بدقة',
          en: 'Connect Meta, TikTok, Snapchat and Google and send them accurate purchase data',
        },
      },
      {
        icon: BarChart3,
        title: { ar: 'نتيجة كل حملة', en: 'Results for every campaign' },
        description: {
          ar: 'اعرف كل حملة جابت كام طلب اتسلم فعلًا، وتكلفة الطلب الواحد',
          en: 'See how many delivered orders each campaign brought and the cost per order',
        },
      },
      {
        icon: Target,
        title: { ar: 'جماهير جاهزة على Meta', en: 'Ready audiences on Meta' },
        description: {
          ar: 'استهدف عملاء شبه أفضل عملاءك، واستبعد اللي بيرفضوا الاستلام',
          en: 'Target people similar to your best customers and exclude those who refuse delivery',
        },
      },
      {
        icon: Share2,
        title: { ar: 'كتالوج منتجات للإعلانات', en: 'A product catalog for ads' },
        description: {
          ar: 'لينك جاهز لمنتجاتك تضيفه في منصات الإعلانات، ويتحدث مع متجرك',
          en: 'A ready link to your products for the ad platforms that stays up to date with your store',
        },
      },
      {
        icon: TrendingUp,
        title: { ar: 'صافي ربحك الحقيقي', en: 'Your real net profit' },
        description: {
          ar: 'أرباحك بعد تكلفة المنتج والشحن والإعلانات والمرتجعات، لكل يوم ولكل منتج',
          en: 'Your profit after product cost, shipping, ads and returns, for every day and every product',
        },
      },
      {
        icon: FileChartColumn,
        title: { ar: 'تقارير تساعدك تقرر', en: 'Reports that help you decide' },
        description: {
          ar: 'تقارير للمبيعات والمنتجات وشركات الشحن، تعرف منها إيه اللي ماشي كويس وإيه اللي محتاج تعديل',
          en: 'Sales, product and carrier reports that show what works well and what needs a change',
        },
      },
    ],
  },
  {
    icon: Settings2,
    title: { ar: 'العملاء والإدارة', en: 'Customers and management' },
    features: [
      {
        icon: UserCheck,
        title: { ar: 'تقييم لكل عميل', en: 'A rating for every customer' },
        description: {
          ar: 'اعرف نسبة استلام العميل لطلباته قبل ما تشحن له، وخد قرارك بثقة',
          en: 'See how often a customer accepts their orders before you ship, and decide with confidence',
        },
      },
      {
        icon: Ban,
        title: { ar: 'حماية من الطلبات غير الجادة', en: 'Protection from unserious orders' },
        description: {
          ar: 'تنبيه بالطلبات المكررة، وحظر للأرقام اللي رفضت الاستلام أكتر من مرة',
          en: 'Alerts for duplicate orders and blocking of numbers that refused delivery several times',
        },
      },
      {
        icon: Users,
        title: { ar: 'صلاحيات لفريقك', en: 'Permissions for your team' },
        description: {
          ar: 'حساب لكل موظف، يشوف ويعمل اللي تسمح له بيه بس، مع متابعة أداء الفريق',
          en: 'An account for every employee with only the access you allow, and a view of team performance',
        },
      },
      {
        icon: KeyRound,
        title: { ar: 'موافقتك على الخطوات المهمة', en: 'Your approval on key steps' },
        description: {
          ar: 'رد المبالغ أو حذف الطلبات ما يتمش إلا بكود موافقة من المدير',
          en: 'Refunding or deleting an order needs an approval code from a manager',
        },
      },
      {
        icon: Bell,
        title: { ar: 'إشعارات لحظية', en: 'Live notifications' },
        description: {
          ar: 'طلب جديد أو تحويل وصل؟ يظهر لك فورًا من غير تحديث الصفحة',
          en: 'A new order or a transfer? It appears at once without reloading the page',
        },
      },
      {
        icon: ShieldCheck,
        title: { ar: 'بياناتك محمية', en: 'Protected data' },
        description: {
          ar: 'اتصال مشفر ونسخة احتياطية كل يوم، وبياناتك ما بتتباعش لأي جهة',
          en: 'An encrypted connection and a daily backup, and your data is never sold',
        },
      },
    ],
  },
];

export type Faq = { icon: Feature['icon']; question: T; answer: T };

// What a merchant asks before paying. Questions stay short: each one is a single line on a phone.
export const faqs: Faq[] = [
  {
    icon: Gift,
    question: { ar: 'هستلم إيه لما أشترك؟', en: 'What do I get?' },
    answer: {
      ar: 'متجر جاهز باسمك: تكتب لفريقنا الشكل اللي في بالك وهو يصممه لك هدية. ومعاه لوحة تحكم فيها تأكيد الطلبات والتحويلات والشحن والمرتجعات والأرباح. كل الباقات فيها نفس المميزات، والفرق في المدة بس',
      en: 'A ready store under your name: tell our team the look you have in mind and they design it as a gift. With it, a dashboard for confirmation, transfers, shipping, returns and profit. Every plan has the same features, only the period differs',
    },
  },
  {
    icon: FileSpreadsheet,
    question: { ar: 'عندي متجر، أنقله إزاي؟', en: 'Can I move my store?' },
    answer: {
      ar: 'لو متجرك على منصة جاهزة، تستورد طلباتك ومنتجاتك بصورها من ملف تجهزه على Excel، وموقعك القديم يفضل شغال لحد ما متجرك الجديد يجهز. ولما تنقل نفس الدومين، تقدر تخلي روابطك القديمة في جوجل والإعلانات تفتح صفحاتها الجديدة. ولو موقعك برمجة خاصة، سيبه شغال زي ما هو: مبرمج موقعك يربطه بلوحة التحكم، وتوصلك طلباته فيها وتستفيد بمميزاتنا',
      en: 'If your store is on a ready-made platform, import your orders, and your products with their pictures, from a file you prepare in Excel, while your old website keeps working until the new store is ready. When you move the same domain, your old links on Google and in ads can open their new pages. If your website is custom built, keep it as it is: your developer connects it to our dashboard, its orders arrive there, and you use our features',
    },
  },
  {
    icon: PackageX,
    question: { ar: 'أقلل رفض الاستلام إزاي؟', en: 'How do I cut refusals?' },
    answer: {
      ar: 'بأربع خطوات قبل الشحن: العميل يأكد طلبه بزر على واتساب، وتشوف نسبة استلامه لطلباته السابقة، وتطلب عربون لو حبيت، وتحظر الرقم اللي رفض الاستلام أكتر من مرة',
      en: 'Four steps before shipping: the customer confirms with a WhatsApp button, you see how many past orders they received, you ask for a deposit if you like, and you block a number that keeps refusing',
    },
  },
  {
    icon: SiWhatsapp,
    question: { ar: 'واتساب متجري هيتأثر؟', en: 'Will WhatsApp change?' },
    answer: {
      ar: 'لأ. رقمك بيتربط بالطريقة الرسمية من Meta، وتفضل تستخدمه عادي من تطبيق واتساب للأعمال على موبايلك، والمحادثات تظهر لك كمان في لوحة التحكم',
      en: 'No. Your number is connected the official Meta way, you keep using it in the WhatsApp Business app on your phone, and the chats also appear in your dashboard',
    },
  },
  {
    icon: HandCoins,
    question: { ar: 'رسالة التأكيد بكام؟', en: 'Cost per message?' },
    answer: {
      ar: 'حوالي 20 قرش للرسالة بسعر Meta في 2026، يعني حوالي 100 ج.م لكل 500 طلب. بتدفعها لشركة Meta من حسابك عندها، والمنصة ما بتاخدش عليها أي زيادة ولا عمولة على طلباتك',
      en: "About 0.20 EGP a message at Meta's 2026 price, so about 100 EGP for 500 orders. You pay Meta from your own account with them; the platform adds nothing and takes no commission on your orders",
    },
  },
  {
    icon: BadgeCheck,
    question: { ar: 'أتأكد من التحويل إزاي؟', en: 'Is the transfer real?' },
    answer: {
      ar: 'تطبيق كوكو باي على موبايل Android بيقرأ رسالة فودافون كاش أو انستا باي أول ما توصل، ويطابق المبلغ مع الطلب. يعني الطلب يتأكد لما المبلغ يوصل حسابك فعلًا، مش بصورة تحويل ممكن تكون متعدلة',
      en: 'The CoCo Pay app on an Android phone reads the Vodafone Cash or InstaPay message as it arrives and matches the amount to the order. An order is confirmed when the amount really reaches your account, not by a picture that may be edited',
    },
  },
  {
    icon: Truck,
    question: { ar: 'أشحن مع أنهي شركة؟', en: 'Which carriers?' },
    answer: {
      ar: 'أي شركة بتتعامل معاها، وبنفس اتفاقك وأسعارك. تضيفها وتحدد سعر كل محافظة، وتطبع البوالص وكشف التسليم، وتعرف المبالغ اللي لسه عندها ليك',
      en: 'Any carrier you already work with, on your own terms and prices. Add it, set a price for each governorate, print waybills and the handover sheet, and see the amounts it still holds for you',
    },
  },
  {
    icon: CalendarCheck,
    question: { ar: 'التجربة المجانية فيها إيه؟', en: 'What is in the trial?' },
    answer: {
      ar: '7 أيام تجرب فيها المتجر والطلبات والشحن والتقارير، من غير أي رسوم. سجل برقم موبايلك وإيميلك وابدأ على طول. تصميم المتجر الهدية بيبدأ بعد الاشتراك',
      en: '7 days to try the store, orders, shipping and reports at no cost. Sign up with your mobile and email and start right away. The gift store design starts after you subscribe',
    },
  },
  {
    icon: RotateCcw,
    question: { ar: 'في تجديد تلقائي؟', en: 'Does it auto-renew?' },
    answer: {
      ar: 'لأ، التجديد بقرارك انت. وتقدر تلغي في أي وقت من غير رسوم، ومتجرك يفضل شغال لآخر المدة المدفوعة. المبلغ المدفوع مش بيترد تلقائيًا، فجرب الأسبوع المجاني الأول واشترك وانت مطمن',
      en: 'No, renewing is your decision. You can cancel at any time with no fee, and your store works until the paid period ends. Payments are not refunded automatically, so use the free week first and subscribe when you are sure',
    },
  },
  {
    icon: ShieldCheck,
    question: { ar: 'لو الاشتراك خلص؟', en: 'What if my plan ends?' },
    answer: {
      ar: 'المتجر ولوحة التحكم بيقفوا مؤقتًا، وبياناتك تفضل محفوظة، وأول ما تجدد كل حاجة ترجع زي ما كانت. لو ما جددتش، بتتمسح بعد حوالي 3 شهور، ويوصلك تنبيه على إيميلك قبلها',
      en: 'The store and dashboard pause, your data is kept, and everything returns as it was once you renew. If you do not renew, it is deleted after about 3 months, with an email warning before that',
    },
  },
];
