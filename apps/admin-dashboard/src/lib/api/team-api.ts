import { api } from '@/lib/api/client';
import type { PayDevice } from '@/lib/api/pay-gateway-api';

/**
 * Team management (owner, 2026-11-26; services/api internal/team). Team members with their numbers
 * (EM-101) and permissions, the permissions and ready roles to pick from, a member's password, and
 * the team's performance. The owner may do everything; a member only what is switched on.
 * CoCo Pay devices: GET /admin/pay-devices, DELETE stops a device at once (owner).
 */

export interface TeamMember {
  id: string;
  number?: string;
  name: string;
  phone: string;
  role: 'owner' | 'employee' | string;
  active: boolean;
  permissions: string[];
  lastActivity: string | null;
}

export interface Permission {
  key: string;
  group: string;
  label: string;
  hint: string;
}

export interface TeamRole {
  key: string;
  label: string;
  hint: string;
  permissions: string[];
}

export interface PermissionCatalog {
  data: Permission[];
  roles: TeamRole[];
  defaults: string[];
}

export interface MemberPerformance {
  userId: string;
  name: string;
  number: string;
  counts: Record<string, number>;
  total: number;
  lastSeen: string | null;
}

export interface MemberInput {
  name: string;
  phone: string;
  password?: string;
  active?: boolean;
  permissions: string[];
}

export const loadPermissions = () => api<PermissionCatalog>('GET', '/admin/team/permissions');
export const loadMembers = async () => (await api<{ data: TeamMember[] }>('GET', '/admin/team/members')).data ?? [];
export const createMember = async (m: MemberInput) => (await api<{ data: TeamMember }>('POST', '/admin/team/members', m)).data;
export const updateMember = (id: string, m: MemberInput) => api<void>('PUT', `/admin/team/members/${id}`, m);
export const setMemberPassword = (id: string, password: string) => api<void>('PUT', `/admin/team/members/${id}/password`, { password });
export const removeMember = (id: string) => api<void>('DELETE', `/admin/team/members/${id}`);
export const loadPerformance = async (from: string, to: string) => (await api<{ data: MemberPerformance[] }>('GET', `/admin/team/performance?from=${from}&to=${to}`)).data ?? [];

export const loadPayDevices = async () => (await api<{ data: PayDevice[] }>('GET', '/admin/pay-devices')).data ?? [];
export const stopPayDevice = (id: string) => api<void>('DELETE', `/admin/pay-devices/${id}`);

/** A device counts as connected when the API saw it in the last 20 minutes (it checks in every 15 minutes). */
export const isDeviceOnline = (d: PayDevice) => !d.revoked && !!d.lastSeenAt && Date.now() - new Date(d.lastSeenAt).getTime() < 20 * 60 * 1000;

/** The actions the performance page counts, in the order shown. */
export const PERFORMANCE_ACTIONS: { key: string; label: string }[] = [
  { key: 'create', label: 'طلبات أنشأها' },
  { key: 'confirm', label: 'طلبات أكدها' },
  { key: 'cancel', label: 'طلبات ألغاها' },
  { key: 'ship', label: 'طلبات شحنها' },
  { key: 'deliver', label: 'طلبات سلّمها' },
  { key: 'confirm_transfer', label: 'تحويلات أكدها' },
];
