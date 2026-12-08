import { BadgeCheck, QrCode } from 'lucide-react';
import type { Way } from '@/components/common/ChooseWayCard';

export type ConfirmWay = 'quick' | 'official';

/** The ways order confirmations are sent; only the official one is offered (owner, 2026-12-08: Koko Done parked, its code kept). */
const ALL_WAYS: Way<ConfirmWay>[] = [
  {
    id: 'quick',
    icon: QrCode,
    title: 'الربط السريع لواتساب',
    pros: ['يُربط رقمك في دقيقة بمسح كود من الهاتف.', 'لا تحاسب Meta على الرسائل.', 'يرى العميل رقمك واسمك كما هو.'],
    cons: ['حد يومي للرسائل حسب عمر الرقم.', 'ليس الربط الرسمي، فقد يتعرض الرقم للحظر إذا كثرت الرسائل.'],
  },
  {
    id: 'official',
    icon: BadgeCheck,
    title: 'الربط المعتمد من Meta',
    pros: ['رقم رسمي دون حد يومي ودون خطر حظر.', 'يرد العميل بضغطة على زر.', 'يظهر وصول الرسالة وقراءتها.'],
    cons: ['تحاسب Meta على كل رسالة.', 'تبدأ الرسائل بعد موافقة Meta على رسالة التأكيد.'],
  },
];

export const CONFIRM_WAYS = ALL_WAYS.filter((w) => w.id === 'official');
