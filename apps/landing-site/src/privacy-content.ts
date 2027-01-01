// The full privacy policy of CoCo Orders, Arabic and English. Every statement matches what the
// platform does today (store, dashboard, API, CoCo Pay, WhatsApp, Messenger, Instagram, ad events, backups).

export type PolicyItem = { label?: string; text: string };
export type PolicySection = { title: string; paragraphs?: string[]; items?: PolicyItem[]; after?: string[] };
export type Policy = { title: string; updated: string; intro: string[]; sections: PolicySection[] };

export const POLICY_EMAIL = 'info@cocoorders.com';

export const privacyAr: Policy = {
  title: 'سياسة الخصوصية',
  updated: 'آخر تحديث: 30 ديسمبر 2026',
  intro: [
    'منصة CoCo Orders تابعة لشركة العرفه للتوريدات العمومية ش م م، سجل تجاري رقم 128314، وعنوانها: قطعة 2/19 المنطقة الصناعية الحرفية ج، مدينة بدر، القاهرة، مصر',
    'CoCo Orders منصة على cocoorders.com تتيح للتجار في مصر فتح متجر إلكتروني وإدارة الطلبات والتأكيد والتحويلات والشحن والمرتجعات. تشمل المنصة موقعها، ولوحة تحكم التاجر، ومتاجر التجار، وتطبيق CoCo Pay على Android',
    'توضح هذه السياسة البيانات التي تتعامل معها المنصة، وسبب ذلك، ومع من تُشارك، وكيف تُحمى، وما حقوق كل شخص في بياناته. تتعامل المنصة مع بيانات عملاء كل متجر نيابة عن التاجر صاحب المتجر، ولا تستخدمها لأي غرض آخر',
  ],
  sections: [
    {
      title: 'البيانات التي تجمعها المنصة',
      items: [
        { label: 'بيانات حساب التاجر:', text: 'الاسم، والبريد الإلكتروني، ورقم الهاتف، وبيانات المتجر، وحسابات فريق العمل التي يضيفها التاجر' },
        { label: 'بيانات عملاء المتجر:', text: 'الاسم، ورقم الهاتف، والعنوان، والمحافظة، وتفاصيل الطلبات والمرتجعات. يُدخلها العميل عند الشراء أو يسجلها التاجر' },
        { label: 'السلات المتروكة:', text: 'إذا كتب العميل اسمه ورقم هاتفه في صفحة الطلب ثم لم يكمله، تُحفظ السلة مع الاسم والرقم ليتمكن المتجر من تذكيره' },
        { label: 'بيانات الدفع:', text: 'رقم عملية التحويل وقيمتها ورقم المحول، لمطابقة التحويل مع الطلب. لا تحفظ المنصة أرقام بطاقات بنكية' },
        { label: 'رسائل واتساب:', text: 'رسائل تأكيد الطلب ورسائل التذكير التي تُرسل باسم المتجر من رقمه المربوط، ورد العميل عليها' },
        {
          label: 'رسائل ماسنجر وإنستجرام والتعليقات:',
          text: 'إذا ربط التاجر صفحته على فيسبوك أو حسابه على إنستجرام، تصل رسائل العملاء إليهما وتُحفظ في محادثات المتجر، وتُقرأ التعليقات على منشورات المتجر للرد التلقائي الذي يحدده التاجر',
        },
        {
          label: 'تطبيق CoCo Pay:',
          text: 'يقرأ التطبيق على هاتف التاجر رسائل SMS الواردة من المرسلين الذين يختارهم التاجر فقط (مثل رسائل المحافظ)، ويتجاهل رسائل غيرهم. ولا يرسل للمنصة نص أي رسالة، بل بيانات التحويل فقط: المبلغ، وآخر 4 أرقام من رقم العملية ومن موبايل المحوّل، واسم المرسل، والوقت',
        },
        {
          label: 'بيانات الإعلانات:',
          text: 'عند وصول زائر إلى المتجر من إعلان، يحفظ متصفحه مصدر الإعلان ومعرفات النقر (مثل fbclid وttclid وgclid) لمدة 30 يومًا، لربط الطلب بالإعلان الذي جاء منه',
        },
        { label: 'بيانات تقنية:', text: 'عنوان IP ونوع المتصفح، لحماية المنصة ولإرسال أحداث الإعلانات عند تفعيلها' },
        { label: 'الصور:', text: 'صور المنتجات التي يرفعها التاجر' },
      ],
    },
    {
      title: 'كيف تُستخدم البيانات',
      items: [
        { text: 'تنفيذ الطلبات وتأكيدها وشحنها وتسجيل المرتجعات والاستبدال' },
        { text: 'مطابقة التحويلات مع الطلبات وحساب المبالغ المستحقة والمحصلة' },
        { text: 'إرسال رسائل الخدمة مثل رمز التسجيل، وتأكيد الطلب، وتذكير العميل بسلته' },
        { text: 'قياس نتائج إعلانات التاجر عندما يربط حساباته الإعلانية' },
        { text: 'حماية المنصة ومنع الاستخدام غير المشروع' },
      ],
      after: ['لا تبيع المنصة أي بيانات، ولا تستخدم بيانات عملاء المتاجر لإعلاناتها الخاصة'],
    },
    {
      title: 'مشاركة البيانات',
      items: [
        { label: 'شركات الشحن:', text: 'تُشارك بيانات الطلب اللازمة للتوصيل فقط مع شركة الشحن أو المندوب الذي يختاره التاجر' },
        {
          label: 'منصات الإعلان:',
          text: 'إذا ربط التاجر حسابه في Meta أو TikTok أو Snapchat أو Google Analytics، تُرسل أحداث الشراء من خادم المنصة مع رقم الهاتف والاسم والمدينة بعد تشفيرها تشفيرًا لا يُعكس (SHA-256)، ومعها عنوان IP ونوع المتصفح. لا يحدث ذلك إلا لمتجر فعّله صاحبه',
        },
        {
          label: 'جماهير Meta:',
          text: 'إذا شغّل التاجر قوائم الجمهور، تُرسل أرقام هواتف عملاء متجره إلى حسابه الإعلاني في Meta بعد تشفيرها تشفيرًا لا يُعكس (SHA-256)، ليصل إعلانه إلى من يناسبه. لا يحدث ذلك إلا لمتجر فعّله صاحبه',
        },
        { label: 'واتساب وماسنجر وإنستجرام:', text: 'تمر رسائل المتجر وردود عملائه عبر خدمات Meta من الحسابات التي يربطها التاجر' },
        { label: 'الدفع الإلكتروني:', text: 'يتم دفع اشتراك التاجر على صفحة إيزي كاش (EasyKash)، ويُرسل إليها اسمه وبريده الإلكتروني ورقم هاتفه وقيمة الاشتراك' },
        { label: 'مزودو الخدمة:', text: 'تُحفظ صور المنتجات والنسخ الاحتياطية المشفرة لدى Cloudflare' },
        {
          label: 'تقييم الاستلام بين المتاجر:',
          text: 'يرى كل متجر على المنصة، عند طلب من رقم هاتف، أرقامًا مجمّعة عن استلام هذا الرقم لطلباته من كل المتاجر: عدد الطلبات المستلمة والمرفوضة وعدد المتاجر وتقييمًا عامًا. لا يرى المتجر أسماء المتاجر الأخرى ولا طلباتها ولا أي بيانات أخرى للعميل. والغرض حماية المتاجر من الطلبات التي تُرفض عند التوصيل',
        },
      ],
      after: ['ولا تُشارك البيانات مع أي جهة أخرى إلا إذا طلبتها جهة قانونية مختصة'],
    },
    {
      title: 'ملفات تعريف الارتباط والتخزين في المتصفح',
      paragraphs: [
        'يحفظ المتجر في متصفح الزائر سلة الشراء ومصدر الإعلان لمدة 30 يومًا، ويقرأ ملفات تعريف الارتباط التي تضعها منصات الإعلان عندما يفعّل التاجر تتبع الإعلانات. وتحفظ لوحة التحكم جلسة الدخول وإعدادات العرض مثل حالة القائمة الجانبية. ويمكن حذف هذه البيانات في أي وقت من إعدادات المتصفح',
      ],
    },
    {
      title: 'الحفظ والحماية',
      items: [
        { text: 'تُحفظ البيانات على خوادم المنصة، ويكون الاتصال بها مشفرًا (HTTPS)' },
        { text: 'تُؤخذ نسخة احتياطية من قاعدة البيانات كل ساعة، وتُحفظ نسخة منها مشفرة خارج الخادم لدى Cloudflare، ولا يمكن فتحها إلا بمفتاح لدى إدارة المنصة' },
        { text: 'تُحذف النسخ الاحتياطية الأقدم من 30 يومًا تلقائيًا' },
        { text: 'العمليات الحساسة مثل رد المبلغ والحذف تحتاج موافقة المدير برمز من تطبيق المصادقة' },
      ],
    },
    {
      title: 'مدة الاحتفاظ بالبيانات',
      paragraphs: [
        'تُحفظ البيانات ما دام حساب التاجر قائمًا، أو بالقدر اللازم لتنفيذ الطلبات وحساب المبالغ. وعند طلب الحذف تُحذف البيانات من المنصة، وتختفي من النسخ الاحتياطية تلقائيًا خلال 30 يومًا',
      ],
    },
    {
      title: 'حقوقك',
      paragraphs: [
        'يمكن للتاجر أو العميل طلب الاطلاع على بياناته أو تصحيحها أو حذفها بمراسلة المنصة على البريد أدناه. ويمكن لعميل المتجر أيضًا التواصل مع التاجر مباشرة. يُرد على الطلب خلال 30 يومًا',
      ],
    },
    {
      title: 'الأطفال',
      paragraphs: ['المنصة موجهة للتجار وعملائهم، وليست موجهة للأطفال، ولا تجمع عمدًا بيانات من هم أقل من 18 عامًا'],
    },
    {
      title: 'التغييرات على هذه السياسة',
      paragraphs: ['عند تغيير هذه السياسة يُحدث تاريخ «آخر تحديث» أعلى الصفحة، وتُبلغ التغييرات المهمة للتجار عبر لوحة التحكم أو البريد الإلكتروني'],
    },
    {
      title: 'التواصل',
      paragraphs: [`لأي سؤال عن الخصوصية أو طلب يخص البيانات: ${POLICY_EMAIL}`],
    },
  ],
};

export const privacyEn: Policy = {
  title: 'Privacy Policy',
  updated: 'Last updated: December 30, 2026',
  intro: [
    'CoCo Orders is a platform operated by Al Arafa General Supplies S.A.E., commercial register no. 128314, plot 2/19, crafts industrial zone C, Badr City, Cairo, Egypt',
    "CoCo Orders is a platform at cocoorders.com that lets merchants in Egypt open an online store and manage orders, confirmation, wallet transfers, shipping and returns. It includes this website, the merchant dashboard, the merchants' stores and the CoCo Pay Android app",
    "This policy explains what data the platform handles, why, who it is shared with, how it is protected, and the rights of each person. The platform handles each store's customer data on behalf of the merchant who owns the store and for no other purpose",
  ],
  sections: [
    {
      title: 'Data the platform collects',
      items: [
        { label: 'Merchant account data:', text: 'name, email, phone number, store details, and the team accounts the merchant adds' },
        {
          label: 'Store customer data:',
          text: 'name, phone number, address, governorate, and order and return details, entered by the customer at checkout or recorded by the merchant',
        },
        {
          label: 'Abandoned carts:',
          text: 'if a customer types a name and phone number at checkout and does not finish, the cart is kept with them so the store can remind the customer',
        },
        { label: 'Payment data:', text: 'transfer transaction number, amount and sender number, to match the transfer to its order. No bank card numbers are stored' },
        { label: 'WhatsApp messages:', text: "order confirmation and reminder messages sent in the store's name from its linked number, and the customer's replies" },
        {
          label: 'Messenger, Instagram and comments:',
          text: "if the merchant links a Facebook page or an Instagram account, the messages customers send there are kept in the store's conversations, and comments on the store's posts are read for the automatic reply the merchant sets",
        },
        {
          label: 'CoCo Pay app:',
          text: "on the merchant's phone, the app reads SMS messages only from the senders the merchant chooses (such as wallet messages) and ignores those of anyone else. It never sends the text of a message, only the transfer details: amount, last 4 digits of the transaction number and of the mobile the money came from, sender name and time",
        },
        {
          label: 'Advertising data:',
          text: 'when a visitor reaches a store from an ad, the browser keeps the ad source and click identifiers (such as fbclid, ttclid, gclid) for 30 days to link the order to that ad',
        },
        { label: 'Technical data:', text: 'IP address and browser type, to protect the platform and to send ad events when enabled' },
        { label: 'Images:', text: 'product images uploaded by the merchant' },
      ],
    },
    {
      title: 'How data is used',
      items: [
        { text: 'To fulfil, confirm and ship orders and record returns and exchanges' },
        { text: 'To match transfers to orders and keep track of amounts owed and collected' },
        { text: 'To send service messages such as the sign-up code, order confirmation and cart reminders' },
        { text: "To measure the merchant's ads when the merchant links ad accounts" },
        { text: 'To protect the platform and prevent misuse' },
      ],
      after: ['The platform never sells data and never uses store customer data for its own advertising'],
    },
    {
      title: 'Sharing',
      items: [
        { label: 'Shipping companies:', text: 'only the order details needed for delivery, shared with the carrier or courier the merchant chooses' },
        {
          label: 'Ad platforms:',
          text: "if a merchant links Meta, TikTok, Snapchat or Google Analytics, purchase events are sent from the platform's server with the phone number, name and city hashed one-way (SHA-256), plus IP address and browser type. This happens only for stores whose owner turned it on",
        },
        {
          label: 'Meta audiences:',
          text: "if a merchant turns on audience lists, the phone numbers of the store's customers are sent to the merchant's own Meta ad account hashed one-way (SHA-256). This happens only for stores whose owner turned it on",
        },
        { label: 'WhatsApp, Messenger and Instagram:', text: "the store's messages and its customers' replies pass through Meta's services from the accounts the merchant links" },
        { label: 'Online payment:', text: "a merchant's subscription is paid on EasyKash's page, which receives the merchant's name, email, phone number and the amount" },
        { label: 'Service providers:', text: 'product images and encrypted backups are stored with Cloudflare' },
        {
          label: 'Delivery rating across stores:',
          text: 'when an order comes from a phone number, every store on the platform sees aggregate figures about how that number received its orders across all stores: received and refused orders, the number of stores and an overall rating. A store never sees the names of other stores, their orders or any other customer data. The purpose is to protect stores from orders refused at the door',
        },
      ],
      after: ['Data is not shared with anyone else unless a competent legal authority requires it'],
    },
    {
      title: 'Cookies and browser storage',
      paragraphs: [
        "Stores keep the shopping cart and the ad source in the visitor's browser for 30 days, and read the cookies set by ad platforms when the merchant turns on ad tracking. The dashboard keeps the sign-in session and display settings such as the sidebar state. This data can be cleared at any time from the browser settings",
      ],
    },
    {
      title: 'Storage and security',
      items: [
        { text: "Data is stored on the platform's servers and every connection is encrypted (HTTPS)" },
        { text: 'A database backup is taken every hour, and an encrypted copy is kept off the server with Cloudflare; it can only be opened with a key held by the platform' },
        { text: 'Backups older than 30 days are deleted automatically' },
        { text: "Sensitive actions such as refunds and deletions need a manager's approval with an authenticator app code" },
      ],
    },
    {
      title: 'Retention',
      paragraphs: [
        "Data is kept while the merchant's account is active, or as long as needed to fulfil orders and settle amounts. When deletion is requested, the data is removed from the platform and disappears from backups automatically within 30 days",
      ],
    },
    {
      title: 'Your rights',
      paragraphs: [
        "A merchant or a customer can ask to see, correct or delete their data by emailing the address below. A store's customer can also contact the merchant directly. Requests are answered within 30 days",
      ],
    },
    {
      title: 'Children',
      paragraphs: ['The platform is meant for merchants and their customers, not for children, and does not knowingly collect data from anyone under 18'],
    },
    {
      title: 'Changes to this policy',
      paragraphs: ['When this policy changes, the "Last updated" date above is updated, and important changes are announced to merchants in the dashboard or by email'],
    },
    {
      title: 'Contact',
      paragraphs: [`For any privacy question or data request: ${POLICY_EMAIL}`],
    },
  ],
};
