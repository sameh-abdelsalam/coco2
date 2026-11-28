import type { ActionResult } from '@/components/data-table';
import { currentActor } from '@/components/common/PinGate';
import { settingsStore } from '@/lib/settings-store';
import { labelPrinted } from '@/lib/order-flow/steps';
import { printCourierSheet, printWaybills } from '@/lib/print-shipping';
import { notify } from '@/lib/notify';
import type { FullOrder } from '@/types';
import { labelIneligibleReason } from './orders-list-config';

const storeName = () => settingsStore.get('default')?.store.name || 'المتجر';

/**
 * Prints the waybills of the eligible orders and records each print in its activity log (on the
 * API when connected). Returns the result to show for the orders that were skipped.
 */
export async function printOrderWaybills(orders: FullOrder[]): Promise<ActionResult> {
  const result: ActionResult = { title: 'طباعة بوالص الشحن', succeeded: [], failed: [] };
  const ready = orders.filter((o) => {
    const reason = labelIneligibleReason(o);
    if (reason) result.failed.push({ id: o.id, label: o.orderNumber, reason });
    return !reason;
  });
  if (ready.length === 0) return result;
  if (!(await printWaybills(ready, storeName()))) {
    notify.error('المتصفح منع نافذة الطباعة', { description: 'اسمح بالنوافذ المنبثقة لهذه الصفحة ثم حاول مرة أخرى.' });
    ready.forEach((o) => result.failed.push({ id: o.id, label: o.orderNumber, reason: 'المتصفح منع نافذة الطباعة' }));
    return result;
  }
  const actor = currentActor();
  for (const o of ready) {
    const error = await labelPrinted(o.id, o.carrierLabel, actor);
    if (error) result.failed.push({ id: o.id, label: o.orderNumber, reason: error });
    else result.succeeded.push({ id: o.id, label: `${o.orderNumber} - ${o.carrierLabel}` });
  }
  return result;
}

/** Prints the courier sheet of the orders that are with a courier or company. */
export function printOrdersCourierSheet(orders: FullOrder[]): void {
  const list = orders.filter((o) => o.carrierLabel && !['delivered', 'cancelled_before_ship', 'delivery_refused', 'full_return', 'exchanged', 'lost'].includes(o.deliveryStatus));
  if (list.length === 0) {
    notify.warning('لا توجد طلبات مسندة لمندوب أو شركة في التحديد');
    return;
  }
  if (!printCourierSheet(list, storeName())) notify.error('المتصفح منع نافذة الطباعة', { description: 'اسمح بالنوافذ المنبثقة لهذه الصفحة ثم حاول مرة أخرى.' });
  else notify.success('كشف المندوب جاهز للطباعة', { description: `${list.length} طلب` });
}
