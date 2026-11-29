import type { ActionResult } from '@/components/data-table';
import { currentActor } from '@/components/common/PinGate';
import { settingsStore } from '@/lib/settings-store';
import { labelPrinted } from '@/lib/order-flow/steps';
import { printWaybills } from '@/lib/print/waybill';
import { printCourierSheet } from '@/lib/print/courier-sheet';
import { choosePaper } from '@/components/common/PrintPaperPrompt';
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
  // Say at once why fewer waybills than selected orders will print (third live review, H-13: two
  // selected, "طباعة 1 بوليصة" with no reason).
  if (result.failed.length > 0) {
    notify.warning(`لن تُطبع بوليصة ${result.failed.length} من الطلبات المحددة`, {
      description: result.failed.map((f) => `${f.label}: ${f.reason}`).join('\n'),
    });
  }
  const paper = await choosePaper('waybill', ready.length);
  // Cancelled: nothing printed and nothing to report.
  if (!paper) return { ...result, succeeded: [], failed: [] };
  await printWaybills(ready, storeName(), paper);
  const actor = currentActor();
  for (const o of ready) {
    const error = await labelPrinted(o.id, actor);
    if (error) result.failed.push({ id: o.id, label: o.orderNumber, reason: error });
    else result.succeeded.push({ id: o.id, label: `${o.orderNumber} - ${o.carrierLabel}` });
  }
  return result;
}

/** Prints the courier sheet of the orders that are with a courier or company. */
export async function printOrdersCourierSheet(orders: FullOrder[]): Promise<void> {
  const list = orders.filter((o) => o.carrierLabel && !['delivered', 'cancelled_before_ship', 'delivery_refused', 'full_return', 'exchanged', 'lost'].includes(o.deliveryStatus));
  if (list.length === 0) {
    notify.warning('لا توجد طلبات مسندة لمندوب أو شركة في التحديد');
    return;
  }
  const paper = await choosePaper('sheet', list.length);
  if (!paper) return;
  await printCourierSheet(list, storeName(), paper);
}
