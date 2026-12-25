import { can, currentUser } from '@/lib/api/session';
import type { OrderActionId } from '@/lib/order-flow/rules';

/** The permission that adds, edits and deletes in each module (auth/permissions.go on the server). */
const EDIT = {
  orders: 'orders.edit',
  products: 'catalog.manage',
  categories: 'catalog.manage',
  customers: 'customers.manage',
  returns: 'returns.manage',
  damaged: 'returns.manage',
} as const;

/** Whether the member may add, edit and delete here; the server refuses the rest anyway. */
export const canEdit = (module: string) => !(module in EDIT) || can(EDIT[module as keyof typeof EDIT]);

const CONFIRM: OrderActionId[] = ['confirm', 'cancel', 'send_confirmation', 'reopen', 'release', 'mark_fake', 'drop_duplicate'];
const MONEY: OrderActionId[] = ['confirm_transfer', 'remind_transfer', 'switch_cod', 'request_prepay', 'refund', 'compensation'];

/** Whether the member may take an order step, the same split as StepPermission on the server. */
export const canStep = (id: OrderActionId) => !currentUser() || can(CONFIRM.includes(id) ? 'orders.confirm' : MONEY.includes(id) ? 'money.transfers' : 'orders.fulfil');
