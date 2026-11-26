import type { FieldErrors } from '@/components/common/form';
import type { Actor } from '@/lib/order-flow/engine';
import type { FullOrder } from '@/types';

/** What a form returns when saved: field errors, an engine error message, or undefined on success. */
export type ActionOutcome = FieldErrors | string | undefined;

/** Every action form gets the order, the current field errors and a slot for its save function. */
export interface ActionFormProps {
  order: FullOrder;
  errors: FieldErrors;
  /** The form's save; it may wait for the server (on the API every step does). */
  runRef: { current: ((actor: Actor) => ActionOutcome | Promise<ActionOutcome>) | null };
}

/** Field errors of a form, or undefined when there are none. */
export const errorsOrNone = (e: FieldErrors) => (Object.keys(e).length ? e : undefined);
