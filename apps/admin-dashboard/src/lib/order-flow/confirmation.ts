import type { ConfirmationState } from '@/types';

/**
 * Labels of the confirmation states. The server runs the confirmation itself (whether WhatsApp can
 * be used, the request, poll, replies, reply time and auto cancel).
 */

export const CONFIRMATION_LABELS: Record<ConfirmationState, string> = {
  manual: 'بانتظار تأكيدك',
  sending: 'جارٍ الإرسال عبر واتساب',
  waiting_reply: 'بانتظار رد العميل على واتساب',
  no_reply: 'لم يرد العميل',
  change_requested: 'أرسل العميل رسالة',
  declined: 'العميل طلب الإلغاء',
  send_failed: 'تعذّر الإرسال عبر واتساب',
  call_needed: 'يحتاج اتصالًا هاتفيًا',
  confirm_blocked: 'تعذّر تأكيد الطلب',
  confirmed: 'تم التأكيد',
};

/** States where the merchant confirms by hand: a store without automatic confirmation, and every problem. */
export const CONFIRMATION_NEEDS_MERCHANT: ConfirmationState[] = ['manual', 'no_reply', 'change_requested', 'declined', 'send_failed', 'call_needed', 'confirm_blocked'];
