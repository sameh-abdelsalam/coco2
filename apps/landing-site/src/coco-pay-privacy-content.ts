// The privacy policy of the CoCo Pay app, Arabic and English. Linked from the app and from Google Play;
// every statement matches what the app and its server do (repository sameh-abdelsalam/coco-pay).
import type { Policy } from './privacy-content';
import { POLICY_EMAIL } from './privacy-content';

export const cocoPayPrivacyAr: Policy = {
  title: 'سياسة خصوصية تطبيق كوكو باي',
  updated: 'آخر تحديث: 1 يناير 2027',
  intro: [
    'كوكو باي (CoCo Pay) تطبيق على Android للتجار، يؤكد تحويلات المحافظ والبنوك لطلبات المتجر تلقائيًا، بقراءة رسائل الاستلام على هاتف التاجر. لا يستلم التطبيق أي مبالغ ولا يحوّلها',
    'توضح هذه السياسة ما يقرؤه التطبيق، وما يرسله، وإلى من، وكيف يُحذف',
  ],
  sections: [
    {
      title: 'ما يقرؤه التطبيق من رسائل SMS',
      items: [
        { text: 'لا يقرأ التطبيق أي رسالة قبل أن يوافق التاجر داخل التطبيق ويمنح صلاحية الرسائل من الهاتف' },
        { text: 'يعرض أسماء المرسلين الموجودين في الهاتف وآخر رسالة من كل منهم على شاشة الهاتف فقط، ليختار التاجر منها المحافظ والبنوك' },
        { text: 'بعد الاختيار يقرأ رسائل المرسلين المختارين فقط، حتى عندما يكون التطبيق مغلقًا، ويستخرج منها المبلغ وآخر 4 أرقام من رقم العملية ومن موبايل المحوّل' },
        { text: 'رسائل الرصيد والأكواد والعروض، ورسائل أي مرسل آخر، لا تُحفظ ولا تُرسل' },
      ],
    },
    {
      title: 'البيانات التي تُرسل',
      items: [
        { label: 'بيانات التحويل:', text: 'المبلغ، وآخر 4 أرقام من رقم العملية ومن موبايل المحوّل، واسم المرسل، ووقت الرسالة، ورمز لا يمكن استرجاع الرسالة منه يمنع تكرار التحويل' },
        {
          label: 'بيانات الهاتف:',
          text: 'نوع الهاتف وطرازه عند الربط، وإصدار التطبيق، وحالة الصلاحيات، وعدد المرسلين المختارين، وعدد التحويلات التي تنتظر الإرسال، ليعرف المتجر أن القراءة تعمل',
        },
      ],
      after: [
        'نص الرسالة لا يخرج من الهاتف أبدًا. ولا يجمع التطبيق جهات الاتصال ولا الموقع ولا الصور، ولا يحتوي على إعلانات أو أدوات تتبع. تُستخدم الكاميرا لمسح كود الربط فقط، ولا تُحفظ منها أي صورة',
      ],
    },
    {
      title: 'مع من تُشارك البيانات',
      paragraphs: [
        'تُرسل البيانات إلى خادم المتجر الذي ربطه التاجر بنفسه فقط، ويعرض التطبيق اسم المتجر وعنوان الخادم قبل الربط. لمتاجر CoCo Orders يكون الخادم هو pay.cocoorders.com',
        'كوكو باي مفتوح المصدر، ويمكن لأي متجر تشغيله على خادم خاص به. في هذه الحالة يكون صاحب ذلك الخادم هو المسؤول عن البيانات المحفوظة عليه',
        'لا تُباع البيانات، ولا تُستخدم في الإعلانات، ولا تُشارك مع أي جهة أخرى إلا إذا طلبتها جهة قانونية مختصة',
      ],
    },
    {
      title: 'الحفظ والحماية',
      items: [
        { text: 'الاتصال بالخادم مشفر (HTTPS)' },
        { text: 'مفتاح ربط الهاتف محفوظ في التخزين الآمن للهاتف، ويمكن للمتجر إيقافه في أي وقت' },
        { text: 'تُحفظ على الهاتف قائمة بآخر التحويلات، دون نص الرسائل' },
      ],
    },
    {
      title: 'مدة الاحتفاظ والحذف',
      items: [
        { label: 'من الهاتف:', text: 'فك ربط الهاتف من إعدادات التطبيق، أو حذف التطبيق، يحذف التحويلات المحفوظة على الهاتف ويوقف القراءة' },
        {
          label: 'من الخادم:',
          text: `تُحفظ بيانات التحويلات ما دام المتجر قائمًا، لأنها سجل مدفوعات طلباته. ويمكن طلب حذفها بمراسلة ${POLICY_EMAIL} بعنوان «طلب حذف بيانات كوكو باي»، ويُرد على الطلب خلال 30 يومًا`,
        },
        { label: 'النسخ الاحتياطية:', text: 'تختفي البيانات المحذوفة من النسخ الاحتياطية تلقائيًا خلال 30 يومًا' },
      ],
    },
    {
      title: 'إيقاف القراءة',
      paragraphs: ['يمكن للتاجر في أي وقت تغيير المرسلين المختارين من التطبيق، أو سحب صلاحية الرسائل من إعدادات الهاتف، أو فك ربط الهاتف'],
    },
    { title: 'الأطفال', paragraphs: ['التطبيق موجه للتجار، وليس موجهًا للأطفال، ولا يجمع عمدًا بيانات من هم أقل من 18 عامًا'] },
    { title: 'التواصل', paragraphs: [`لأي سؤال عن هذه السياسة أو عن بياناتك: ${POLICY_EMAIL}`] },
  ],
};

export const cocoPayPrivacyEn: Policy = {
  title: 'CoCo Pay app privacy policy',
  updated: 'Last updated: January 1, 2027',
  intro: [
    'CoCo Pay is an Android app for merchants. It confirms wallet and bank transfers for a store’s orders automatically by reading the “money received” messages on the merchant’s phone. The app never receives or moves money',
    'This policy explains what the app reads, what it sends, to whom, and how it is deleted',
  ],
  sections: [
    {
      title: 'What the app reads from SMS',
      items: [
        { text: 'The app reads no message before the merchant agrees inside the app and grants the phone’s SMS permission' },
        { text: 'It lists the senders on the phone with the last message of each, on the phone’s screen only, so the merchant can choose the wallets and banks' },
        {
          text: 'After that it reads the messages of the chosen senders only, even when the app is closed, and takes the amount and the last 4 digits of the transaction number and of the mobile the money came from',
        },
        { text: 'Balances, codes, offers and the messages of any other sender are never stored or sent' },
      ],
    },
    {
      title: 'Data that is sent',
      items: [
        {
          label: 'Transfer data:',
          text: 'the amount, the last 4 digits of the transaction number and of the mobile the money came from, the sender’s name, the time of the message, and a code that prevents counting a transfer twice and from which the message cannot be recovered',
        },
        {
          label: 'Phone data:',
          text: 'the phone’s make and model when linking, the app version, the state of the permissions, how many senders are chosen and how many transfers wait to be sent, so the store knows that reading works',
        },
      ],
      after: [
        'The text of a message never leaves the phone. The app does not collect contacts, location or photos, and has no ads or trackers. The camera is used only to scan the linking code, and no picture is kept',
      ],
    },
    {
      title: 'Who the data is shared with',
      paragraphs: [
        'Data goes only to the server of the store the merchant linked; the app shows the store’s name and the server’s address before linking. For CoCo Orders stores the server is pay.cocoorders.com',
        'CoCo Pay is open source, and any store can run it on its own server. In that case the owner of that server is responsible for the data stored on it',
        'Data is never sold, never used for advertising, and never shared with anyone else unless a competent legal authority requires it',
      ],
    },
    {
      title: 'Storage and security',
      items: [
        { text: 'The connection to the server is encrypted (HTTPS)' },
        { text: 'The phone’s linking key is kept in the phone’s secure storage, and the store can stop it at any time' },
        { text: 'A list of recent transfers is kept on the phone, without the text of the messages' },
      ],
    },
    {
      title: 'Retention and deletion',
      items: [
        { label: 'From the phone:', text: 'unlinking the phone in the app’s settings, or removing the app, deletes the transfers kept on the phone and stops reading' },
        {
          label: 'From the server:',
          text: `transfer data is kept while the store exists, as the payment record of its orders. To request deletion, write to ${POLICY_EMAIL} with the subject “CoCo Pay data deletion request”; requests are answered within 30 days`,
        },
        { label: 'Backups:', text: 'deleted data disappears from backups automatically within 30 days' },
      ],
    },
    {
      title: 'Stopping the reading',
      paragraphs: ['The merchant can change the chosen senders in the app, withdraw the SMS permission in the phone’s settings, or unlink the phone at any time'],
    },
    { title: 'Children', paragraphs: ['The app is for merchants. It is not directed at children and does not knowingly collect data from anyone under 18'] },
    { title: 'Contact', paragraphs: [`For any question about this policy or your data: ${POLICY_EMAIL}`] },
  ],
};
