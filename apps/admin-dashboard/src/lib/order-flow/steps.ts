import { api, errorMessage } from '@/lib/api/client';
import { putOrder } from '@/lib/api/orders-api';
import { refreshSideData } from '@/lib/api/sync';
import type { FullOrder, LostRecord, StatusActor } from '@/types';

/** Who did it, and who approved it (a manager's authenticator code for a team member). */
export interface Actor {
  name: string;
  approvedBy?: string;
  reason?: string;
  /** The manager's code a team member typed; the server checks it. */
  pin?: string;
}

/** What each step sends to the server (the same fields as the Go engine's actions). */
export interface StepInputs {
  confirmOrder: { allowShortage: boolean; channel?: NonNullable<FullOrder['confirmation']>['channel'] };
  handToCourier: { carrier: string; carrierLabel: string; trackingNumber: string };
  markDelivered: { collected: number; shortReason?: string };
  cancelOrder: { reason: string; by?: StatusActor };
  markLost: { note: string } & Omit<LostRecord, 'goodsCost' | 'resendOrderId'>;
  confirmTransfer: { amount: number; reference: string };
  requestPrepay: { amount: number; channel: string; arrived: boolean; reference?: string; senderPhone?: string };
  refundCustomer: { channel: string; to: string; reference: string; fee?: number };
  recordCompensation: { amount: number; reference: string };
}

/**
 * The order steps the screens run, with the engine's names and inputs. Each step is sent to the
 * server (which checks it again and saves it), and the server's copy of the order replaces the one
 * in the store. Each returns the error message to show, or undefined when it succeeded.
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

export const confirmOrder = (id: string, input: StepInputs['confirmOrder'], actor: Actor) => remote(id, 'confirm', input, actor);

export const startProcessing = (id: string, actor: Actor) => remote(id, 'process', {}, actor);

export const handToCourier = (id: string, input: StepInputs['handToCourier'], actor: Actor) => remote(id, 'ship', input, actor);

export const markDelivered = (id: string, input: StepInputs['markDelivered'], actor: Actor) => remote(id, 'deliver', input, actor);

export const cancelOrder = (id: string, input: StepInputs['cancelOrder'], actor: Actor) => remote(id, 'cancel', input, actor);

export const markLost = (id: string, input: StepInputs['markLost'], actor: Actor) => remote(id, 'lost', input, actor);

export const reopenOrder = (id: string, actor: Actor) => remote(id, 'reopen', { reason: actor.reason }, actor);

export const confirmTransfer = (id: string, input: StepInputs['confirmTransfer'], actor: Actor) => remote(id, 'confirm_transfer', input, actor);

export const requestPrepay = (id: string, input: StepInputs['requestPrepay'], actor: Actor) => remote(id, 'request_prepay', input, actor);

export const remindTransfer = (id: string, actor: Actor) => remote(id, 'remind_transfer', {}, actor);

export const switchToCod = (id: string, actor: Actor) => remote(id, 'switch_cod', {}, actor);

export const refundCustomer = (id: string, input: StepInputs['refundCustomer'], actor: Actor) => remote(id, 'refund', input, actor);

export const recordCompensation = (id: string, input: StepInputs['recordCompensation'], actor: Actor) => remote(id, 'compensation', input, actor);

/** Sends (or sends again) the WhatsApp confirmation message. */
export const sendConfirmation = (id: string, actor: Actor) => remote(id, 'send_confirmation', {}, actor);

/** The three decisions on a held order (the suspect orders page). */
export const releaseOrder = (id: string, actor: Actor) => remote(id, 'release', {}, actor);
export const markFake = (id: string, block: boolean, actor: Actor) => remote(id, 'mark_fake', { block }, actor);
export const dropDuplicate = (id: string, actor: Actor) => remote(id, 'drop_duplicate', {}, actor);

/** A lost shipment sent again as a new order. */
export async function resendLostOrder(id: string): Promise<Result> {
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

/** Assigns the shipment to a company or courier before shipping (saved with a history line). */
export const assignCarrier = (id: string, carrier: string, carrierLabel: string, actor: Actor): Promise<Result> => remote(id, 'assign_carrier', { carrier, carrierLabel }, actor);

/** Writes the shipment's tracking number once the order is out (many orders ship without one). */
export const setTracking = (id: string, trackingNumber: string, actor: Actor): Promise<Result> => remote(id, 'set_tracking', { trackingNumber }, actor);

/** Records that the order's waybill was printed (a line in its activity log). */
export const labelPrinted = (id: string, actor: Actor): Promise<Result> => remote(id, 'label_printed', {}, actor);
