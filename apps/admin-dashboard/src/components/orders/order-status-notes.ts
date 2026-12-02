import type { NoteTone } from '@/components/data-table';
import type { FullOrder, OrderStatusViewId } from '@/types';
import { orderStatusView } from './order-statuses';

/**
 * What each delivery status means, said in full for the delivery accordion (owner, 2026-11-28).
 * The tone picks the note's background: waiting amber, failure red, done green.
 */
const STATUS_VIEW_NOTES: Record<OrderStatusViewId, { tone: NoteTone; text: string }> = {
  new: { tone: 'info', text: 'طلب جديد لم يُؤكَّد بعد. تُرسل رسالة التأكيد للعميل على واتساب، أو يمكن تأكيده يدويًا.' },
  awaiting_confirmation: { tone: 'waiting', text: 'أُرسلت رسالة التأكيد للعميل على واتساب، وفي انتظار رده بأحد الأرقام.' },
  confirmation_failed: { tone: 'danger', text: 'فشل التأكيد: لم يرد العميل على رسالة واتساب في الوقت المحدد. اتصل به وأكّد الطلب أو ألغه.' },
  payment_failed: {
    tone: 'danger',
    text: 'فشل التحويل: انتهت مهلة التحويل ولم يصل المبلغ، فلا يُؤكَّد الطلب ولا يُجهَّز. اختر: تذكير العميل، أو التحويل إلى الدفع عند الاستلام، أو التأكيد يدويًا، أو الإلغاء.',
  },
  confirmed_manual: { tone: 'success', text: 'أُكِّد الطلب يدويًا، وهو جاهز للتجهيز.' },
  confirmed_auto: { tone: 'success', text: 'أكّد العميل الطلب على واتساب، وهو جاهز للتجهيز.' },
  cancelled_manual: { tone: 'neutral', text: 'أُلغي الطلب يدويًا قبل الشحن، وأُعيدت منتجاته إلى المخزون.' },
  cancelled_auto: { tone: 'neutral', text: 'أُلغي الطلب تلقائيًا قبل الشحن، وأُعيدت منتجاته إلى المخزون.' },
  processing: { tone: 'info', text: 'الطلب قيد التجهيز والتغليف، والخطوة التالية تسليمه لشركة الشحن.' },
  shipped: { tone: 'info', text: 'سُلِّم الطلب لشركة الشحن، وهو في الطريق إلى العميل.' },
  delivered: { tone: 'success', text: 'وصل الطلب إلى العميل واستلمه.' },
  delivery_refused: { tone: 'danger', text: 'رفض العميل استلام الطلب، وتعود الشحنة إلى المتجر.' },
  full_return: { tone: 'neutral', text: 'أعاد العميل الطلب كاملًا بعد استلامه.' },
  partial_return: { tone: 'neutral', text: 'أعاد العميل جزءًا من الطلب بعد استلامه.' },
  exchanged: { tone: 'info', text: 'استبدل العميل منتجات من الطلب، وأُنشئ طلب بديل مرتبط به.' },
  lost: { tone: 'danger', text: 'الشحنة مفقودة أو تالفة لدى شركة الشحن.' },
};

/**
 * The note for this order. A new order that waits for its wallet transfer says so instead of the
 * plain "new" note: it cannot be confirmed or prepared until the transfer arrives.
 */
export function deliveryStatusNote(o: FullOrder): { tone: NoteTone; text: string } {
  const view = orderStatusView(o);
  if (view === 'new' && o.transfer?.state === 'awaiting')
    return { tone: 'waiting', text: 'الطلب في انتظار تحويل العميل. لا يمكن تأكيده أو تجهيزه حتى يصل التحويل، أو يُحوَّل إلى الدفع عند الاستلام.' };
  if (view === 'new' && o.transfer?.state === 'checking') return { tone: 'waiting', text: 'أرسل العميل رقم عملية التحويل ويجري فحصه. يُؤكَّد الطلب بعد التأكد من وصول المبلغ.' };
  return STATUS_VIEW_NOTES[view];
}
