// The full terms and conditions of CoCo Orders, Arabic and English.
// Compliant with Egyptian Law, Central Bank regulations, and payment gateway standards (EasyKash).
import type { Policy } from './privacy-content';

export const termsAr: Policy = {
  title: 'الشروط والأحكام',
  updated: 'آخر تحديث: 30 ديسمبر 2026',
  intro: [
    'منصة CoCo Orders تابعة لشركة العرفه للتوريدات العمومية ش م م، سجل تجاري رقم 128314، وعنوانها: قطعة 2/19 المنطقة الصناعية الحرفية ج، مدينة بدر، القاهرة، مصر',
    'أهلاً بك في منصة CoCo Orders (cocoorders.com). تُحدد هذه الشروط والأحكام القواعد والضوابط المنظمة لاستخدامك للمنصة، ولوحة تحكم التاجر، والمتاجر الإلكترونية، وتطبيق CoCo Pay، وكافة الخدمات والواجهات البرمجية التابعة لها',
    'يُعد تسجيلك لحساب على المنصة أو استخدامك لأي من خدماتها موافقة صريحة وكاملة على هذه الشروط والالتزام بها. إذا كنت لا توافق على هذه الشروط، يرجى التوقف فورًا عن استخدام المنصة',
  ],
  sections: [
    {
      title: '1. طبيعة الخدمة والمنصة',
      paragraphs: [
        'CoCo Orders هي منصة برمجيات سحابية كخدمة (SaaS) مخصصة للتجار في جمهورية مصر العربية، توفر أدوات رقمية لإنشاء المتاجر الإلكترونية، وإدارة الطلبات، وتأكيدها عبر واتساب، ومطابقة تحويلات المحافظ الإلكترونية، وإدارة الشحن والمرتجعات، وحساب مستحقات الطلبات',
        'المنصة وسيط تقني يوفر البنية التحتية والبرمجيات للتاجر، ولا تُعد طرفًا في أي علاقة بيع أو تعاقد بين التاجر وعملائه النهائيين، ولا تملك المنتجات المعروضة في متاجر التجار ولا تتدخل في تسعيرها أو جودتها',
      ],
    },
    {
      title: '2. الأهلية والتسجيل وأمن الحساب',
      items: [
        {
          label: 'الأهلية:',
          text: 'يجب ألا يقل عمر المستخدم عن 18 عامًا، وأن يمتلك الأهلية القانونية الكاملة لإبرام العقود ومزاولة النشاط التجاري وفقًا للقوانين المعمول بها في جمهورية مصر العربية',
        },
        {
          label: 'صحة البيانات:',
          text: 'يلتزم التاجر بتقديم معلومات صحيحة ودقيقة ومحدثة عند التسجيل (الاسم، البريد الإلكتروني، رقم الهاتف، والبيانات التجارية)، وتحديثها دوريًا عند حدوث أي تغيير',
        },
        {
          label: 'سرية الحساب:',
          text: 'التاجر مسؤول مسؤولية كاملة عن الحفاظ على سرية بيانات تسجيل الدخول ورموز الأمان (OTP) ورموز موافقة المدير، وعن كافة الأنشطة والعمليات التي تتم من خلال حسابه',
        },
      ],
    },
    {
      title: '3. التزامات التاجر والأنشطة والسلع المحظورة',
      paragraphs: [
        'يلتزم التاجر بالامتثال التام للقوانين واللوائح السارية في جمهورية مصر العربية، وتعليمات البنك المركزي المصري، وضوابط بوابات الدفع الإلكتروني. يُحظر تمامًا استخدام المنصة في أي نشاط غير قانوني أو احتيالي أو مشبوه',
      ],
      items: [
        {
          label: 'السلع المحظورة:',
          text: 'يُحظر عرض أو بيع أي أسلحة أو ذخائر، أو مواد مخدرة أو خاضعة للرقابة، أو أدوية ومستحضرات طبية غير مرخصة، أو منتجات التبغ والسجائر الإلكترونية، أو الكحوليات، أو المنتجات المقلدة والمقرصنة ومنتهكة حقوق الملكية الفكرية، أو أي سلع مخالفة للنظام العام والآداب العامة',
        },
        {
          label: 'المعاملات المالية المحظورة:',
          text: 'يُحظر استخدام المنصة في غسيل الأموال، أو التمويل غير المشروع، أو المقامرة والمراهنات، أو تقديم خدمات تحويل أموال بدون ترخيص رسمي، أو أي ممارسات تجارية خادعة ومضللة',
        },
        { label: 'حماية بيانات العملاء:', text: 'يلتزم التاجر بحماية بيانات عملائه الشخصية وعدم استغلالها أو بيعها أو استخدامها في إرسال رسائل غير مرغوب فيها (Spam)' },
      ],
      after: [
        'تحتفظ CoCo Orders بالحق في تعليق أو إغلاق أي متجر أو حساب فورًا وبدون إنذار مسبق في حال ثبوت مخالفة أي من هذه البنود، مع إبلاغ الجهات القانونية والرقابية المختصة عند اللزوم',
      ],
    },
    {
      title: '4. الاشتراكات والرسوم والدفع الإلكتروني',
      items: [
        { label: 'باقات الخدمة:', text: 'توفر المنصة باقات اشتراك متعددة، موضحة الرسوم والمميزات بوضوح على الموقع الإلكتروني بالجنيه المصري (ج.م)' },
        {
          label: 'الفوترة والتجديد:',
          text: 'تُدفع رسوم الاشتراك مقدمًا بحسب مدة الباقة المختارة الموضحة على الموقع، ولا يتجدد الاشتراك تلقائيًا: يختار التاجر الباقة التي تناسبه عند كل تجديد',
        },
        {
          label: 'بوابة الدفع الإلكتروني:',
          text: 'تتم معالجة المدفوعات والاشتراكات عبر بوابة الدفع الإلكتروني المعتمدة إيزي كاش (EasyKash)، الخاضعة لضوابط البنك المركزي المصري ومعايير أمان بطاقات الدفع العالمية (PCI-DSS). تدعم البوابة الدفع ببطاقات فيزا وماستركارد وميزة، والمحافظ الإلكترونية، وفوري، وأمان، وApple Pay',
        },
        {
          label: 'حماية بيانات الدفع:',
          text: 'لا تقوم CoCo Orders بحفظ أو تخزين أي أرقام بطاقات بنكية أو بيانات تحقق سرية (CVV) على خوادمها، وتتم معالجة كافة العمليات المالية عبر اتصال مشفر وآمن مباشرة لدى بوابة الدفع',
        },
      ],
    },
    {
      title: '5. سياسة تسليم وتقديم الخدمة الرقمية',
      paragraphs: ['نظرًا لأن CoCo Orders تقدم خدمات برمجية سحابية (SaaS):'],
      items: [
        {
          label: 'التسليم الفوري:',
          text: 'يتم تسليم وتفعيل الخدمة إلكترونيًا وفوريًا بمجرد إتمام عملية التسجيل وسداد الرسوم. تتاح لوحة التحكم والمتجر مباشرة دون الحاجة لأي شحن مادي أو تدخل يدوي',
        },
        { label: 'إشعار التفعيل:', text: 'يظهر تفعيل الاشتراك ومدته فورًا في لوحة التحكم، وتصل التاجر رسالة تأكيد على واتساب' },
      ],
    },
    {
      title: '6. حقوق الملكية الفكرية',
      items: [
        {
          label: 'ملكية المنصة:',
          text: 'كافة حقوق الملكية الفكرية والعلامات التجارية والبرمجيات والتصاميم وقواعد البيانات الخاصة بمنصة CoCo Orders وتطبيق CoCo Pay هي ملكية حصرية للمنصة ومحمية بموجب القوانين المصرية والمعاهدات الدولية',
        },
        {
          label: 'محتوى التاجر:',
          text: 'يحتفظ التاجر بملكية كافة المحتويات والصور والبيانات التي يرفعها إلى متجره، ويمنح المنصة ترخيصًا محدودًا لاستخدام هذه المحتويات بالقدر اللازم لتقديم وتشغيل وتطوير الخدمات',
        },
      ],
    },
    {
      title: '7. إخلاء المسؤولية وحدودها',
      items: [
        { text: 'تُقدم المنصة «كما هي» و«حسب المتاح»، وتبذل أقصى جهد مهني لضمان استقرار الخوادم وسلامة البيانات والنسخ الاحتياطي المستمر' },
        {
          text: 'لا تتحمل المنصة أي مسؤولية عن أي خسائر غير مباشرة أو فقدان أرباح ناتج عن تعطل مؤقت في شبكات الاتصال أو خدمات الأطراف الثالثة (مثل واتساب أو شركات الشحن أو بوابات الدفع)',
        },
        { text: 'التاجر هو المسؤول قانونيًا وضريبيًا وتجاريًا عن كافة منتجاته ومعاملاته مع المستهلكين وشركات الشحن' },
      ],
    },
    {
      title: '8. الإنهاء وإلغاء الحساب',
      paragraphs: [
        'يحق للتاجر إنهاء حسابه وإلغاء اشتراكه في أي وقت بمراسلة فريق الدعم، أو بعدم التجديد عند انتهاء المدة. وتخضع طلبات استرداد الرسوم لأحكام «سياسة الاسترجاع والإلغاء» المعتمدة لدى المنصة',
        'يحق للمنصة إنهاء أو تعليق الحساب في حال عدم سداد الرسوم المستحقة، أو انتهاك شروط الاستخدام، أو تلقي شكاوى رسمية مؤكدة بوجود ممارسات احتيالية',
      ],
    },
    {
      title: '9. القانون الواجب التطبيق والاختصاص القضائي',
      paragraphs: [
        'تخضع هذه الشروط والأحكام وتُفسر وفقًا للقوانين والتشريعات السارية في جمهورية مصر العربية. وتختص المحاكم المصرية المختصة بالقاهرة حصريًا بالفصل في أي نزاع ينشأ عن أو يتعلق بتطبيق هذه الشروط أو استخدام المنصة',
      ],
    },
    {
      title: '10. بيانات التواصل والاستفسارات',
      paragraphs: [
        'لأي استفسار بخصوص هذه الشروط والأحكام أو خدمات المنصة:',
        'البريد الإلكتروني: info@cocoorders.com',
        'الهاتف / واتساب: +20 103 503 6657',
        'فيسبوك: facebook.com/CocoOrders',
        'العنوان: جمهورية مصر العربية، القاهرة',
      ],
    },
  ],
};

export const termsEn: Policy = {
  title: 'Terms and Conditions',
  updated: 'Last updated: December 30, 2026',
  intro: [
    'CoCo Orders is operated by Al Arafa General Supplies S.A.E., commercial register no. 128314, plot 2/19, crafts industrial zone C, Badr City, Cairo, Egypt',
    'Welcome to CoCo Orders (cocoorders.com). These Terms and Conditions govern your access to and use of our platform, merchant dashboard, storefronts, the CoCo Pay app, and all related services and APIs',
    'By registering an account or using any of our services, you expressly agree to be bound by these Terms. If you do not agree, please discontinue using the platform immediately',
  ],
  sections: [
    {
      title: '1. Nature of the Service',
      paragraphs: [
        'CoCo Orders is a Software-as-a-Service (SaaS) e-commerce enablement and order management platform built for merchants in the Arab Republic of Egypt. We provide digital tools for online stores, WhatsApp automated confirmation, mobile wallet transfer verification, shipping logistics, returns, and order balances',
        'CoCo Orders acts as a technology infrastructure provider. We are not a party to transactions between merchants and their end customers, and we do not own, inspect, or price merchant products',
      ],
    },
    {
      title: '2. Eligibility, Registration, and Account Security',
      items: [
        {
          label: 'Eligibility:',
          text: 'You must be at least 18 years old and possess full legal capacity to enter into binding agreements and conduct commercial activities under the laws of Egypt',
        },
        { label: 'Accuracy of Data:', text: 'Merchants must provide accurate, complete, and up-to-date information during registration and keep it updated at all times' },
        {
          label: 'Security:',
          text: 'You are solely responsible for maintaining the confidentiality of your login credentials, OTP codes, and manager authorization keys, and for all activities that occur under your account',
        },
      ],
    },
    {
      title: '3. Merchant Obligations and Prohibited Activities',
      paragraphs: [
        'Merchants must comply with all applicable Egyptian laws, Central Bank of Egypt regulations, and payment gateway rules. The platform must never be used for illegal, fraudulent, or suspicious activities',
      ],
      items: [
        {
          label: 'Prohibited Goods:',
          text: 'Sale of weapons, ammunition, illegal drugs, unlicensed pharmaceuticals, tobacco/e-cigarettes, alcohol, counterfeit goods, pirated intellectual property, or goods violating public order and morals is strictly prohibited',
        },
        {
          label: 'Prohibited Financial Transactions:',
          text: 'Money laundering, terrorism financing, gambling, unlicensed money transfers, or deceptive business practices are strictly forbidden',
        },
        { label: 'Customer Data Protection:', text: 'Merchants must safeguard customer personal data and must never sell, lease, or misuse it for unsolicited marketing (spam)' },
      ],
      after: [
        'CoCo Orders reserves the right to immediately suspend or terminate any store or account violating these terms, and report such violations to Egyptian authorities when appropriate',
      ],
    },
    {
      title: '4. Subscriptions, Fees, and Electronic Payments',
      items: [
        { label: 'Plans:', text: 'Subscription tiers and pricing are clearly displayed on the website in Egyptian Pounds (EGP / ج.م)' },
        {
          label: 'Billing:',
          text: 'Subscriptions are billed in advance for the length of the chosen plan shown on the website, and never renew automatically: the merchant chooses a plan at each renewal',
        },
        {
          label: 'Payment Gateway:',
          text: 'Payments and subscriptions are securely processed through EasyKash, an authorized payment gateway operating under Central Bank of Egypt regulations and PCI-DSS compliance standards. Supported methods include Visa, Mastercard and Meeza cards, mobile wallets, Fawry, Aman and Apple Pay',
        },
        {
          label: 'Payment Security:',
          text: 'CoCo Orders never stores raw payment card numbers or CVV codes on its servers. All transactions are encrypted and transmitted directly to the payment gateway',
        },
      ],
    },
    {
      title: '5. Digital Service Delivery',
      paragraphs: ['Since CoCo Orders is a cloud-based Software-as-a-Service (SaaS) platform:'],
      items: [
        {
          label: 'Instant Delivery:',
          text: 'Service delivery and account activation occur electronically and immediately upon successful registration and payment. Access to the dashboard and store is instant, with no physical shipping required',
        },
        {
          label: 'Confirmation Notice:',
          text: 'The active subscription and its period appear in the dashboard at once, and the merchant receives a confirmation message on WhatsApp',
        },
      ],
    },
    {
      title: '6. Intellectual Property',
      items: [
        {
          label: 'Platform IP:',
          text: 'All software, trademarks, brand assets, code, designs, and databases related to CoCo Orders and the CoCo Pay app remain the exclusive property of CoCo Orders and are protected by law',
        },
        {
          label: 'Merchant Content:',
          text: 'Merchants retain full ownership of their store content, images, and catalog, granting CoCo Orders a limited license necessary to host, operate, and maintain the service',
        },
      ],
    },
    {
      title: '7. Limitation of Liability',
      items: [
        { text: "The platform is provided on an 'as is' and 'as available' basis, with high standards of reliability, encryption, and daily backups" },
        {
          text: 'CoCo Orders is not liable for indirect damages or lost profits arising from temporary outages in third-party services (such as WhatsApp, telecom networks, shipping couriers, or banking gateways)',
        },
        { text: 'Merchants remain solely responsible for tax, commercial, and consumer compliance regarding products sold to their customers' },
      ],
    },
    {
      title: '8. Termination and Cancellation',
      paragraphs: [
        'Merchants may cancel their subscription at any time by contacting support, or by not renewing when it ends. Refund eligibility is governed by our published Refund and Cancellation Policy',
        'CoCo Orders may terminate or suspend accounts for non-payment, breach of terms, or verified fraudulent conduct',
      ],
    },
    {
      title: '9. Governing Law and Jurisdiction',
      paragraphs: [
        'These Terms are governed by and construed in accordance with the laws of the Arab Republic of Egypt. The competent courts in Cairo, Egypt shall have exclusive jurisdiction over any disputes arising from or relating to these Terms or the use of the service',
      ],
    },
    {
      title: '10. Contact Information',
      paragraphs: [
        'For any inquiries regarding these Terms and Conditions or the platform:',
        'Email: info@cocoorders.com',
        'Phone / WhatsApp: +20 103 503 6657',
        'Facebook: facebook.com/CocoOrders',
        'Address: Cairo, Arab Republic of Egypt',
      ],
    },
  ],
};
