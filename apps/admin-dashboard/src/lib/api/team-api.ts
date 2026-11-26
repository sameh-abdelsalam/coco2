import { api } from '@/lib/api/client';
import type { PayDevice } from '@/lib/api/pay-gateway-api';

/**
 * The store's team and koko Pay phones (Settings > الفريق والأجهزة). Employees: GET and POST
 * /admin/employees (owner only). Phones: GET /admin/pay-devices, and DELETE /admin/pay-devices/{id}
 * stops a phone's key at once (owner only). Every record carries its number (EM-101, DV-101).
 */

export interface Employee {
  id: string;
  number?: string;
  name: string;
  email: string;
  role: 'owner' | 'employee' | string;
  active: boolean;
}

export const loadEmployees = async () => (await api<{ data: Employee[] }>('GET', '/admin/employees')).data ?? [];

export const addEmployee = async (input: { name: string; email: string; password: string }) =>
  (await api<{ user: Employee }>('POST', '/admin/employees', input)).user;

export const loadPayDevices = async () => (await api<{ data: PayDevice[] }>('GET', '/admin/pay-devices')).data ?? [];

export const stopPayDevice = (id: string) => api<void>('DELETE', `/admin/pay-devices/${id}`);

/** A phone counts as connected when the API saw it in the last 3 minutes (it checks in every minute). */
export const isPhoneOnline = (d: PayDevice) => !d.revoked && !!d.lastSeenAt && Date.now() - new Date(d.lastSeenAt).getTime() < 3 * 60 * 1000;
