// The full refund and cancellation policy of CoCo Orders, Arabic and English.
// Compliant with Egyptian Consumer Protection Law No. 181 of 2018 and EasyKash payment gateway requirements.
import type { Policy } from './privacy-content';

export const refundAr: Policy = {
  title: 'سياسة الاسترجاع والإلغاء واسترداد المبلغ',
  updated: 'آخر تحديث: 30 نوفمبر 2026',
  intro: [
    'تلتزم منصة CoCo Orders (cocoorders.com) بأعلى معايير الشفافية وحماية حقوق المشتركين، وفقًا لقوانين حماية المستهلك المعمول بها في جمهورية مصر العربية وضوابط بوابات الدفع الإلكتروني (إيزي كاش).',
    'توضح هذه السياسة حقوق المشترك في إلغاء الاشتراك، وشروط وضوابط استرداد المبالغ المالية، والمدد الزمنية المحددة للعمليات.',
  ],
  sections: [
    {
      title: '1. سياسة إلغاء الاشتراك',
      items: [
        { label: 'الإلغاء في أي وقت:', text: 'يحق للتاجر المشترك إلغاء اشتراكه في أي وقت عبر لوحة تحكم التاجر أو بالتواصل المباشر مع فريق الدعم الفني.' },
        { label: 'بدون رسوم إلغاء:', text: 'لا تفرض المنصة أي رسوم أو غرامات على إلغاء الاشتراك.' },
        { label: 'استمرار الخدمة:', text: 'عند طلب الإلغاء، يظل الحساب متاحًا ويعمل بكافة مميزاته حتى نهاية الفترة المدفوعة مسبقًا، ولا يتم تجديد الاشتراك تلقائيًا للدورة التالية.' },
      ],
    },
    {
      title: '2. ضمان استرداد المبلغ (14 يومًا)',
      paragraphs: ['التزامًا بقانون حماية المستهلك المصري رقم 181 لسنة 2018، توفر CoCo Orders ضمان استرداد المبلغ خلال 14 يومًا من تاريخ الاشتراك الأول:'],
      items: [
        {
          label: 'فترة الضمان:',
          text: 'يحق للمشترك الجديد طلب استرداد كامل قيمة الاشتراك المدفوع خلال 14 يومًا من تاريخ بدء الاشتراك الأول في حال واجه مشاكل تقنية لم نتمكن من حلها أو لم تلائم الخدمة احتياجات متجره.',
        },
        { label: 'بدون تعقيدات:', text: 'يكفي تقديم طلب الاسترداد موضحًا البريد الإلكتروني للحساب وسبب الطلب، ويتم فحص الطلب والرد عليه خلال 48 ساعة عمل.' },
      ],
    },
    {
      title: '3. آلية وطريقة رد المبالغ',
      items: [
        {
          label: 'نفس وسيلة الدفع الأصلية:',
          text: 'تُرد المبالغ المستردة تلقائيًا وبشكل مباشر إلى نفس وسيلة الدفع التي استخدمها التاجر عند السداد عبر بوابة الدفع إيزي كاش (البطاقة البنكية Visa أو Mastercard أو ميزة، أو المحفظة الإلكترونية).',
        },
        {
          label: 'المدة الزمنية للرد:',
          text: 'بعد اعتماد طلب الاسترداد من جانبنا، يتم تحويل العملية فورًا إلى البنك وبوابة الدفع، وتستغرق المبالغ عادةً من 7 إلى 14 يوم عمل بنكي لتظهر في كشف حساب بطاقة أو محفظة العميل، وذلك حسب سياسة البنك المصدر للبطاقة.',
        },
        { label: 'إشعار المعاملة:', text: 'يصل العميل إشعار بريدي ورقم مرجعي لعملية الاسترداد لمتابعتها مع البنك المصدر.' },
      ],
    },
    {
      title: '4. الحالات غير المؤهلة للاسترداد',
      paragraphs: ['لا يسري حق الاسترداد في الحالات التالية:'],
      items: [
        { text: 'تقديم طلب الاسترداد بعد انقضاء مهلة 14 يومًا المحددة من تاريخ الاشتراك.' },
        { text: 'تجديدات الاشتراك الدورية التالية للاشتراك الأول، ما لم يتم إخطار الدعم بطلب الإلغاء قبل موعد التجديد.' },
        { text: 'الحسابات التي تم إيقافها أو حظرها بسبب انتهاك شروط الاستخدام، أو مزاولة أنشطة وسلع محظورة، أو ارتكاب ممارسات احتيالية.' },
      ],
    },
    {
      title: '5. سياسة تسليم الخدمة وتأكيدها',
      paragraphs: ['بما أن الخدمة المقدمة هي برمجيات رقمية سحابية (SaaS):'],
      items: [
        { text: 'يتم تسليم الخدمة فور سداد الرسوم مباشرة، ويتاح للتاجر الدخول إلى لوحة التحكم فورًا.' },
        { text: 'في حال حدوث أي عطل تقني غير متوقع يمنع الوصول إلى الحساب بعد الدفع، يتم احتساب مدة الاشتراك من وقت حل العطل وإتاحة الوصول الفعلي.' },
      ],
    },
    {
      title: '6. تقديم طلب الاسترداد والتواصل',
      paragraphs: [
        'لتقديم طلب استرداد أو إلغاء أو لأي استفسار مالي، يرجى التواصل مع فريق الدعم الفني:',
        'البريد الإلكتروني: info@cocoorders.com',
        'الهاتف / واتساب: +20 103 503 6657',
        'فيسبوك: facebook.com/CocoOrders',
        'ساعات العمل: من السبت إلى الخميس (9:00 ص - 6:00 م بتوقيت القاهرة)، والدعم الفني الطارئ متاح على مدار الساعة.',
      ],
    },
  ],
};

export const refundEn: Policy = {
  title: 'Refund and Cancellation Policy',
  updated: 'Last updated: November 30, 2026',
  intro: [
    'Koko Orders (cocoorders.com) is committed to fairness, transparency, and consumer protection in accordance with Egyptian Consumer Protection Law No. 181 of 2018 and electronic payment gateway (EasyKash) standards.',
    'This policy explains your rights to cancel your subscription, request a refund, and the applicable timeframes and procedures.',
  ],
  sections: [
    {
      title: '1. Subscription Cancellation',
      items: [
        { label: 'Cancel Anytime:', text: 'Merchants can cancel their subscription at any time directly through the dashboard or by contacting our support team.' },
        { label: 'No Hidden Fees:', text: 'There are no cancellation penalties or hidden exit fees.' },
        {
          label: 'Service Continuation:',
          text: 'Upon cancellation, full access to your account and features continues until the end of your current paid billing period, with no automatic renewal.',
        },
      ],
    },
    {
      title: '2. 14-Day Money-Back Guarantee',
      paragraphs: ['Pursuant to Egyptian Consumer Protection Law, we provide a 14-day money-back guarantee for new subscribers:'],
      items: [
        {
          label: 'Guarantee Period:',
          text: 'If you are a new subscriber and the platform does not meet your operational needs or you experience unresolved technical issues, you may request a full refund within 14 days of your initial subscription payment.',
        },
        { label: 'Simple Process:', text: 'Submit your refund request with your account email and reason. Requests are reviewed and processed within 48 business hours.' },
      ],
    },
    {
      title: '3. Refund Processing and Payouts',
      items: [
        {
          label: 'Original Payment Method:',
          text: 'All refunds are processed automatically back to the original payment method used via EasyKash (Visa, Mastercard, Meeza cards, or mobile wallets).',
        },
        {
          label: 'Timeframe:',
          text: "Once approved by our team, refunds are submitted to the banking gateway. It typically takes 7 to 14 business days for the funds to reflect in your card or wallet statement, depending on your issuing bank's clearing cycle.",
        },
        { label: 'Transaction Reference:', text: 'You will receive an email confirmation with the refund reference number for tracking with your bank.' },
      ],
    },
    {
      title: '4. Ineligible Refund Requests',
      paragraphs: ['Refunds cannot be issued under the following circumstances:'],
      items: [
        { text: 'Requests submitted after the expiration of the 14-day guarantee period.' },
        { text: 'Subsequent automatic renewal cycles where cancellation was not requested prior to the renewal date.' },
        { text: 'Accounts suspended or terminated due to violations of our Terms of Service, prohibited goods, or fraudulent activities.' },
      ],
    },
    {
      title: '5. Digital Service Delivery',
      paragraphs: ['As a Software-as-a-Service (SaaS) provider:'],
      items: [
        { text: 'Service delivery is instant upon completed payment, granting immediate access to the dashboard and merchant store.' },
        { text: 'If any unexpected technical issue delays access, the subscription validity period will be extended accordingly from the moment full access is restored.' },
      ],
    },
    {
      title: '6. How to Request a Refund & Support',
      paragraphs: [
        'To submit a refund or cancellation request, please contact our support team:',
        'Email: info@cocoorders.com',
        'Phone / WhatsApp: +20 103 503 6657',
        'Facebook: facebook.com/CocoOrders',
        'Working Hours: Saturday through Thursday (9:00 AM - 6:00 PM Cairo Time), with emergency technical support available 24/7.',
      ],
    },
  ],
};
