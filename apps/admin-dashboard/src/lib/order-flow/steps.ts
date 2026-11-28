import { api, errorMessage, isApiMode } from '@/lib/api/client';
import { putOrder } from '@/lib/api/orders-api';
import { refreshSideData } from '@/lib/api/sync';
import * as local from '@/lib/order-flow/engine';
import type { Actor } from '@/lib/order-flow/engine';
import { resendLostOrder as localResend } from '@/lib/return-registration';
import { sendConfirmation as localSend } from '@/lib/order-flow/confirmation';
import { changeOrder } from '@/lib/order-history';
import type { FullOrder } from '@/types';

/**
 * The order steps the screens run, with the engine's names and inputs. On the API each step is
 * sent to the server (which checks it again and saves it), and the server's copy of the order
 * replaces the local one; without the API the local engine runs as before. Each returns the
 * error message to show, or undefined when it succeeded.
 */

type Result = string | undefined;

async function remote(id: string, action: string, body: object, actor: Actor): Promise<Result> {
  try {
    const res = await api<{ data: FullOrder }>('POST', `/admin/orders/${id}/actions/${action}`, body, { pin: actor.pin });
    putOrder(res.data);
    // The step may also have moved stock, the customer record, collections or return cases.
    refreshSideData();
    return undefined;
  } catch (e) {
    return errorMessage(e);
  }
}

export const confirmOrder = (id: string, input: Parameters<typeof local.confirmOrder>[1], actor: Actor) =>
  isApiMode ? remote(id, 'confirm', input, actor) : Promise.resolve(local.confirmOrder(id, input, actor));

export const startProcessing = (id: string, actor: Actor) =>
  isApiMode ? remote(id, 'process', {}, actor) : Promise.resolve(local.startProcessing(id, actor));

export const handToCourier = (id: string, input: Parameters<typeof local.handToCourier>[1], actor: Actor) =>
  isApiMode ? remote(id, 'ship', input, actor) : Promise.resolve(local.handToCourier(id, input, actor));

export const markDelivered = (id: string, input: Parameters<typeof local.markDelivered>[1], actor: Actor) =>
  isApiMode ? remote(id, 'deliver', input, actor) : Promise.resolve(local.markDelivered(id, input, actor));

export const cancelOrder = (id: string, input: Parameters<typeof local.cancelOrder>[1], actor: Actor) =>
  isApiMode ? remote(id, 'cancel', input, actor) : Promise.resolve(local.cancelOrder(id, input, actor));

export const markLost = (id: string, input: Parameters<typeof local.markLost>[1], actor: Actor) =>
  isApiMode ? remote(id, 'lost', input, actor) : Promise.resolve(local.markLost(id, input, actor));

export const reopenOrder = (id: string, actor: Actor) =>
  isApiMode ? remote(id, 'reopen', { reason: actor.reason }, actor) : Promise.resolve(local.reopenOrder(id, actor));

export const confirmTransfer = (id: string, input: Parameters<typeof local.confirmTransfer>[1], actor: Actor) =>
  isApiMode ? remote(id, 'confirm_transfer', input, actor) : Promise.resolve(local.confirmTransfer(id, input, actor));

export const remindTransfer = (id: string, actor: Actor) =>
  isApiMode ? remote(id, 'remind_transfer', {}, actor) : Promise.resolve(local.remindTransfer(id, actor));

export const switchToCod = (id: string, actor: Actor) =>
  isApiMode ? remote(id, 'switch_cod', {}, actor) : Promise.resolve(local.switchToCod(id, actor));

export const refundCustomer = (id: string, input: Parameters<typeof local.refundCustomer>[1], actor: Actor) =>
  isApiMode ? remote(id, 'refund', input, actor) : Promise.resolve(local.refundCustomer(id, input, actor));

export const recordCompensation = (id: string, input: Parameters<typeof local.recordCompensation>[1], actor: Actor) =>
  isApiMode ? remote(id, 'compensation', input, actor) : Promise.resolve(local.recordCompensation(id, input, actor));

/** Sends (or sends again) the WhatsApp confirmation message. */
export async function sendConfirmation(id: string, actor: Actor): Promise<Result> {
  if (isApiMode) return remote(id, 'send_confirmation', {}, actor);
  localSend(id);
  return undefined;
}

/** A lost shipment sent again as a new order. */
export async function resendLostOrder(id: string, actor: Actor): Promise<Result> {
  if (!isApiMode) {
    localResend(id, actor);
    return undefined;
  }
  try {
    const res = await api<{ data: FullOrder }>('POST', `/admin/orders/${id}/resend`, {});
    putOrder(res.data);
    // The step may also have moved stock, the customer record, collections or return cases.
    refreshSideData();
    return undefined;
  } catch (e) {
    return errorMessage(e);
  }
}

/** Assigns the shipment to a company or courier before shipping (saved on the API with a history line). */
export const assignCarrier = (id: string, carrier: string, carrierLabel: string, actor: Actor): Promise<Result> =>
  isApiMode
    ? remote(id, 'assign_carrier', { carrier, carrierLabel }, actor)
    : Promise.resolve(changeOrder(id, { carrier, carrierLabel }, { kind: 'carrier', text: `أُسند الطلب إلى ${carrierLabel}` }) as undefined);

/** Records that the order's waybill was printed (a line in its activity log). */
export const labelPrinted = (id: string, carrierLabel: string, actor: Actor): Promise<Result> =>
  isApiMode ? remote(id, 'label_printed', {}, actor) : Promise.resolve(changeOrder(id, {}, { kind: 'label', text: `طُبعت بوليصة الشحن مع ${carrierLabel}` }) as undefined);
