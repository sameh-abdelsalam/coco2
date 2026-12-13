// Every text and link on the CoCo Orders intro site. Copy is Egyptian colloquial Arabic (owner, 2026-12-13) and plain English, English digits only,
// and describes only what CoCo Orders does today.
import type { ComponentType } from 'react';
import type { T } from './i18n';
import {
  BadgeCheck,
  Banknote,
  BarChart3,
  Bell,
  CreditCard,
  Globe,
  Megaphone,
  MessagesSquare,
  Package,
  Printer,
  RotateCcw,
  Settings2,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Store,
  TicketPercent,
  TrendingUp,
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
  title: T;
  description: T;
  whatsapp?: boolean;
};

// Marketing copy for the Egyptian merchant (owner, 2026-12-13): Arabic in Egyptian colloquial, English plain.
export const highlights: Feature[] = [
  {
    icon: Store,
    title: { ar: 'كل شغلك في مكان واحد', en: 'All your work in one place' },
    description: {
      ar: 'المتجر والطلبات والتأكيد والتحويلات والشحن والمرتجعات في لوحة واحدة. من غير إكسيل ولا ورق ولا برامج متفرقة',
      en: 'Store, orders, confirmation, transfers, shipping and returns in one dashboard. No spreadsheets, no paper, no scattered apps',
    },
  },
  {
    icon: SiWhatsapp,
    whatsapp: true,
    title: { ar: 'العميل بيأكد لوحده', en: 'Customers confirm by themselves' },
    description: {
      ar: 'رسالة واتساب رسمية لكل عميل، يدوس «تأكيد الطلب» والطلب يتأكد لوحده. وداعًا لمكالمات التأكيد',
      en: 'An official WhatsApp message to every customer, one tap on «Confirm order» and it is confirmed. Goodbye confirmation calls',
    },
  },
  {
    icon: Banknote,
    title: { ar: 'كل جنيه متسجل', en: 'Every pound on record' },
    description: {
      ar: 'تعرف كل طلب اتحصل منه كام، وفاضل كام، ورجع للعميل كام، وشركة الشحن ماسكة كام',
      en: 'Know for every order what was collected, what is left, what went back to the customer and what the carrier holds',
    },
  },
];

export type FeatureGroup = { icon: Feature['icon']; title: T; features: Feature[] };

export const featureGroups: FeatureGroup[] = [
  {
    icon: Store,
    title: { ar: 'متجرك', en: 'Your store' },
    features: [
      {
        icon: Sparkles,
        title: { ar: 'متجر شكله احترافي في دقايق', en: 'A professional store in minutes' },
        description: {
          ar: 'صمم متجرك وصفحات الهبوط بالذكاء الاصطناعي من غير مبرمج ولا مصمم، ومع أي باقة سنوية التصميم بيتعملك جاهز',
          en: 'Design your store and landing pages with AI, no developer or designer needed, and any yearly plan comes with the design done for you',
        },
      },
      {
        icon: Globe,
        title: { ar: 'دومين باسم متجرك', en: 'A domain in your store name' },
        description: {
          ar: 'اربط متجرك بالدومين بتاعك، فعميلك يشتري من اسمك انت مش من اسم حد تاني',
          en: 'Connect your store to your own domain, so customers buy from your name, not someone else’s',
        },
      },
      {
        icon: Package,
        title: { ar: 'منتجات ومخزون مظبوط', en: 'Products and stock that add up' },
        description: {
          ar: 'مقاسات وألوان وأقسام، والمخزون بيتظبط لوحده مع كل طلب وكل مرتجع، فمتبيعش حاجة مش عندك',
          en: 'Sizes, colors and categories, with stock that updates by itself on every order and return, so you never sell what you do not have',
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
        title: { ar: 'واتساب رسمي من Meta', en: 'Official WhatsApp from Meta' },
        description: {
          ar: 'رقم متجرك بيتربط بالطريقة الرسمية بتاعة Meta، وتفضل شغال عليه من واتساب للأعمال عادي، والطلبات بتتأكد لوحدها',
          en: "Your store's number connects the official Meta way, you keep using it in WhatsApp Business, and orders confirm by themselves",
        },
      },
      {
        icon: CreditCard,
        title: { ar: 'استلم بالطريقة اللي تريحك', en: 'Get paid the way you like' },
        description: {
          ar: 'تحويل على فودافون كاش وانستا باي من غير عمولة وسيط، أو بوابة دفع بالفيزا والمحافظ، أو الدفع عند الاستلام، أو عربون',
          en: 'Transfers by Vodafone Cash and InstaPay with no middleman fee, a gateway for cards and wallets, cash on delivery, or a deposit',
        },
      },
      {
        icon: Smartphone,
        title: { ar: 'CoCo Pay يكشف التحويل المضروب', en: 'CoCo Pay catches fake transfers' },
        description: {
          ar: 'التطبيق بيقرا رسالة المحفظة على موبايلك ويطابقها مع الطلب لوحده، فمفيش سكرين شوت متعدلة هتعدي عليك',
          en: 'The app reads the wallet message on your phone and matches it to the order, so no edited screenshot gets past you',
        },
      },
    ],
  },
  {
    icon: Truck,
    title: { ar: 'الشحن والتشغيل', en: 'Shipping and operations' },
    features: [
      {
        icon: Truck,
        title: { ar: 'اشحن مع اللي يريحك', en: 'Ship with whoever suits you' },
        description: {
          ar: 'مناديبك أو أي شركة شحن بتتعامل معاها، وكل شحنة متسجلة بمندوبها وتكلفتها',
          en: 'Your own couriers or any carrier you work with, with every shipment recorded with its courier and cost',
        },
      },
      {
        icon: Printer,
        title: { ar: 'البوالص بضغطة', en: 'Waybills in one click' },
        description: {
          ar: 'بوالص وكشوف مناديب جاهزة تطبعها على أي مقاس ورق، من غير ما تكتب حاجة بإيدك',
          en: 'Waybills and courier sheets ready to print on any paper size, with nothing written by hand',
        },
      },
      {
        icon: RotateCcw,
        title: { ar: 'المرتجع والتحصيل تحت عينك', en: 'Returns and collection in sight' },
        description: {
          ar: 'رفض واسترجاع واستبدال وتالف متسجلين صح، وكل مبلغ مع شركة الشحن متابع لحد ما يوصلك',
          en: 'Refusals, returns, exchanges and damaged goods recorded right, and every amount with the carrier followed until it reaches you',
        },
      },
    ],
  },
  {
    icon: Megaphone,
    title: { ar: 'التسويق والرسائل', en: 'Marketing and messages' },
    features: [
      {
        icon: MessagesSquare,
        title: { ar: 'كل الرسايل في مكان واحد', en: 'Every message in one place' },
        description: {
          ar: 'رسايل وتعليقات فيسبوك وانستجرام وواتساب في صندوق واحد، مع رد تلقائي على التعليقات',
          en: 'Facebook, Instagram and WhatsApp messages and comments in one inbox, with auto replies to comments',
        },
      },
      {
        icon: ShoppingCart,
        title: { ar: 'رجّع السلة المتروكة', en: 'Bring back abandoned carts' },
        description: {
          ar: 'العميل كتب رقمه ومكملش؟ رسالة تذكير بتروحله لوحدها وترجعلك بيعة كانت هتضيع',
          en: 'A customer typed their number and left? A reminder goes out by itself and brings back a sale you would have lost',
        },
      },
      {
        icon: TicketPercent,
        title: { ar: 'أكواد خصم ونشرة بريدية', en: 'Discount codes and newsletter' },
        description: {
          ar: 'اعمل عروض بأكواد خصم، وجمّع إيميلات عملائك عشان تبعتلهم الجديد',
          en: 'Run offers with discount codes and collect your customers’ emails to send them what is new',
        },
      },
    ],
  },
  {
    icon: TrendingUp,
    title: { ar: 'النمو والإعلانات', en: 'Growth and ads' },
    features: [
      {
        icon: UserCheck,
        title: { ar: 'اعرف عميلك قبل ما تشحن', en: 'Know your customer before shipping' },
        description: {
          ar: 'تقييم لكل عميل من تاريخه معاك، فتعرف مين بيستلم ومين بيرفض قبل ما تدفع شحن على الفاضي',
          en: 'A rating for every customer from their history with you, so you know who accepts and who refuses before paying for shipping',
        },
      },
      {
        icon: Megaphone,
        title: { ar: 'اعرف إعلانك جاب كام', en: 'Know what your ads bring' },
        description: {
          ar: 'ربط مع Meta وتيك توك وسناب شات وجوجل، وتعرف كل حملة جابت كام طلب وصرفت كام',
          en: 'Connected to Meta, TikTok, Snapchat and Google, so you know how many orders each campaign brought and what it cost',
        },
      },
      {
        icon: BarChart3,
        title: { ar: 'مكسبك الحقيقي', en: 'Your real profit' },
        description: {
          ar: 'المبيعات والأرباح بعد الشحن والإعلانات والمرتجع، يوم بيوم ومنتج بمنتج',
          en: 'Sales and profit after shipping, ads and returns, day by day and product by product',
        },
      },
    ],
  },
  {
    icon: Settings2,
    title: { ar: 'الإدارة والأمان', en: 'Management and security' },
    features: [
      {
        icon: Users,
        title: { ar: 'فريقك شغال وانت مطمن', en: 'Your team works, you stay calm' },
        description: {
          ar: 'صلاحيات لكل موظف، وأي حاجة حساسة لازم توافق عليها انت',
          en: 'Permissions for every employee, and anything sensitive needs your approval',
        },
      },
      {
        icon: Bell,
        title: { ar: 'كل جديد يوصلك لحظتها', en: 'Everything new reaches you live' },
        description: {
          ar: 'طلب جديد، تحويل وصل، مرتجع رجع: كله بيظهرلك على طول من غير ما تعمل تحديث للصفحة',
          en: 'A new order, a transfer in, a return back: it all shows up at once without reloading the page',
        },
      },
      {
        icon: ShieldCheck,
        title: { ar: 'بياناتك في أمان', en: 'Your data is safe' },
        description: {
          ar: 'اتصال مشفر ونسخة احتياطية كل يوم، وبياناتك مش بتتباع لحد',
          en: 'An encrypted connection and a backup every day, and your data is never sold',
        },
      },
    ],
  },
];

export type Faq = { question: T; answer: T };

export const faqs: Faq[] = [
  {
    question: { ar: 'يعني إيه CoCo Orders؟', en: 'What is CoCo Orders?' },
    answer: {
      ar: 'منصة للتاجر المصري فيها متجرك الإلكتروني وكل شغل الطلبات: تأكيد على واتساب، ومطابقة التحويلات، والشحن، والمرتجعات، وحساب كل مبلغ',
      en: 'A platform for Egyptian merchants with your online store and all your order work: WhatsApp confirmation, transfer matching, shipping, returns and every amount accounted for',
    },
  },
  {
    question: { ar: 'أبدأ إزاي؟', en: 'How do I start?' },
    answer: {
      ar: 'دوس «افتح متجرك الآن»، هيوصلك كود على إيميلك، ضيف منتجاتك وابدأ تستقبل طلبات. التجربة 7 أيام ببلاش',
      en: 'Tap «Open your store now», a code reaches your email, add your products and start taking orders. The trial is 7 days free',
    },
  },
  {
    question: { ar: 'تأكيد الواتساب بيشتغل إزاي؟', en: 'How does WhatsApp confirmation work?' },
    answer: {
      ar: 'بعد ما تربط رقم متجرك، كل عميل بتوصله رسالة فيها تفاصيل طلبه، يدوس «تأكيد الطلب» أو «إلغاء الطلب» والطلب يتأكد أو يتلغي لوحده',
      en: "Once your store's number is connected, every customer gets a message with the order details, taps Confirm or Cancel, and the order is confirmed or cancelled by itself",
    },
  },
  {
    question: { ar: 'التحويلات بتتطابق مع الطلبات إزاي؟', en: 'How are transfers matched to orders?' },
    answer: {
      ar: 'تطبيق CoCo Pay بيشتغل على موبايل Android اللي بتوصله رسايل المحفظة، ويطابق كل تحويل مع طلبه برقم العملية والمبلغ. والسكرين شوت لوحدها عمرها ما تأكد تحويل',
      en: 'The CoCo Pay app runs on the Android phone that gets the wallet messages and matches each transfer to its order by transaction number and amount. A screenshot alone never confirms a transfer',
    },
  },
  {
    question: { ar: 'أدفع الاشتراك إزاي؟ وعملائي يدفعوا إزاي؟', en: 'How do I pay, and how do my customers pay?' },
    answer: {
      ar: 'الاشتراك بيتدفع أونلاين من بوابة إيزي كاش بالفيزا أو ماستركارد أو ميزة أو المحافظ أو فوري أو أمان. وعملاءك يدفعوا عند الاستلام، أو يحولوا كل المبلغ أو جزء منه على فودافون كاش وانستا باي',
      en: 'The subscription is paid online through EasyKash by Visa, Mastercard, Meeza, mobile wallets, Fawry or Aman. Your customers pay on delivery, or transfer all or part of the amount by Vodafone Cash and InstaPay',
    },
  },
  {
    question: { ar: 'الأسعار كام؟', en: 'What does it cost?' },
    answer: {
      ar: 'تلات باقات وكلها فيها كل المميزات: 3 شهور ب 3,900 ج.م، و6 شهور + شهر هدية ب 7,500 ج.م، و9 شهور + 3 شهور هدية ب 10,000 ج.م. ومن غير أي عمولة على طلباتك',
      en: 'Three plans, all with every feature: 3 months for 3,900 EGP, 6 months + 1 free month for 7,500 EGP, and 9 months + 3 free months for 10,000 EGP. With no commission on your orders',
    },
  },
  {
    question: { ar: 'بياناتي في أمان؟', en: 'Is my data safe?' },
    answer: {
      ar: 'أيوه. الاتصال مشفر، وفيه نسخة احتياطية مشفرة كل يوم، وبياناتك مش بتتباع ولا بتستخدم في إعلانات',
      en: 'Yes. The connection is encrypted, there is an encrypted backup every day, and your data is never sold or used for ads',
    },
  },
];
