import { useEffect, useState } from 'react';
import { useCollection } from '@/lib/collection';
import { normalizePhone } from '@/lib/order-catalog';
import { customersStore, findCustomerByPhone, type Customer } from '@/lib/customers-store';

/**
 * The saved customer with this mobile number (main or extra), read from the server once per
 * number; the dashboard holds only the customers it has read. Undefined until found, or when the
 * number is not a customer.
 */
export function useCustomerOfPhone(phone: string | undefined): Customer | undefined {
  const [customers] = useCollection(customersStore);
  const p = normalizePhone(phone ?? '');
  const [foundId, setFoundId] = useState<{ phone: string; id?: string }>({ phone: '' });

  useEffect(() => {
    if (p.length < 11) return;
    let alive = true;
    findCustomerByPhone(p)
      .then((c) => alive && setFoundId({ phone: p, id: c?.id }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [p]);

  if (p.length < 11 || foundId.phone !== p || !foundId.id) return undefined;
  return customers.find((c) => c.id === foundId.id);
}
