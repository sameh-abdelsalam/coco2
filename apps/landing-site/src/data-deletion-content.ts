// Data deletion instructions of CoCo Orders, Arabic and English. Linked from the Meta app settings
// (Data Deletion Instructions URL); every statement matches the privacy policy.
import type { Policy } from './privacy-content';
import { POLICY_EMAIL } from './privacy-content';

export const dataDeletionAr: Policy = {
  title: 'حذف البيانات',
  updated: 'آخر تحديث: 5 ديسمبر 2026',
  intro: ['توضح هذه الصفحة كيفية طلب حذف البيانات من منصة CoCo Orders (cocoorders.com)، بما فيها البيانات الواردة من حسابات فيسبوك وإنستجرام وواتساب التي يربطها التاجر بالمنصة.'],
  sections: [
    {
      title: 'طريقة طلب الحذف',
      items: [
        { label: 'بالبريد الإلكتروني:', text: `إرسال رسالة إلى ${POLICY_EMAIL} بعنوان «طلب حذف البيانات»، مع البريد الإلكتروني أو رقم الهاتف المسجل في المنصة.` },
        {
          label: 'إلغاء الربط من فيسبوك:',
          text: 'يمكن إزالة تطبيق CoCo Orders من إعدادات حساب فيسبوك (التطبيقات ومواقع الويب)، فيتوقف وصول المنصة إلى بيانات الحساب، ثم إرسال طلب الحذف بالبريد لحذف ما سبق حفظه.',
        },
      ],
    },
    {
      title: 'البيانات التي تُحذف',
      paragraphs: [
        'بيانات الحساب، وبيانات المتجر، والرسائل والمحادثات الواردة من القنوات المربوطة، ورموز الربط مع فيسبوك وإنستجرام وواتساب.',
        'تُحفظ فقط البيانات التي يلزم القانون بالاحتفاظ بها، مثل سجلات الفواتير والمعاملات المالية، وللمدة التي يحددها القانون.',
      ],
    },
    {
      title: 'المدة',
      paragraphs: ['يُرد على الطلب خلال 30 يومًا، وتُحذف البيانات من المنصة، وتختفي من النسخ الاحتياطية تلقائيًا خلال 30 يومًا.'],
    },
  ],
};

export const dataDeletionEn: Policy = {
  title: 'Data deletion',
  updated: 'Last updated: December 5, 2026',
  intro: [
    'This page explains how to request deletion of data from CoCo Orders (cocoorders.com), including data received from the Facebook, Instagram and WhatsApp accounts a merchant connects to the platform.',
  ],
  sections: [
    {
      title: 'How to request deletion',
      items: [
        { label: 'By email:', text: `Send a message to ${POLICY_EMAIL} with the subject "Data deletion request", including the email or phone number registered on the platform.` },
        {
          label: 'Disconnect from Facebook:',
          text: 'Remove the CoCo Orders app from your Facebook account settings (Apps and websites) to stop the platform accessing the account, then send the email request to delete what was already stored.',
        },
      ],
    },
    {
      title: 'What is deleted',
      paragraphs: [
        'Account data, store data, messages and conversations received from connected channels, and the Facebook, Instagram and WhatsApp connection tokens.',
        'Only data the law requires to be kept, such as invoice and payment records, is retained, for the period the law sets.',
      ],
    },
    {
      title: 'Timing',
      paragraphs: ['Requests are answered within 30 days; data is removed from the platform and disappears from backups automatically within 30 days.'],
    },
  ],
};
