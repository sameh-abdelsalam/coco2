import { api, setApprovalKind } from '@/lib/api/client';

/**
 * Manager approval with an authenticator app (services/api internal/managerauth, contract in
 * docs/04_API_CONTRACTS.md section 2.1): linking a manager's app, unlinking, and the audit log.
 */

export type LinkStatus = 'none' | 'pending' | 'active';

export interface ManagerLink {
  userId: string;
  name: string;
  status: 'pending' | 'active';
  locked: boolean;
  createdAt: string;
  activatedAt: string | null;
}

export interface ManagerAuthStatus {
  /** A manager is linked: protected actions need a code, not the PIN. */
  enabled: boolean;
  /** Only for managers (the owner). */
  me?: LinkStatus;
  managers?: ManagerLink[];
}

/** Reads the state and tells the API client whether protected actions take a code or the PIN. */
export async function loadManagerAuthStatus(): Promise<ManagerAuthStatus> {
  const s = await api<ManagerAuthStatus>('GET', '/admin/manager-auth/status');
  setApprovalKind(s.enabled ? 'code' : 'pin');
  return s;
}

export interface LinkStart {
  otpauthUri: string;
  secret: string;
  issuer: string;
  digits: number;
  period: number;
}

/** A new secret for the signed-in manager; the server returns it only this once. */
export const startLink = () => api<LinkStart>('POST', '/admin/manager-auth/setup');

/** Activates the link with the first code shown by the app. */
export const confirmLink = (code: string) => api<{ status: 'active'; message: string }>('POST', '/admin/manager-auth/setup/confirm', { code });

/** Removes a manager's link (owner only); the manager links again from the start. */
export const unlinkManager = (userId: string) => api<{ message: string }>('DELETE', `/admin/manager-auth/managers/${userId}`);

export interface AuditEntry {
  id: string;
  actorUserId: string | null;
  actorName: string;
  action: string;
  actionLabel: string;
  entityType: string;
  entityId: string;
  result: 'accepted' | 'rejected' | 'locked';
  reason: 'ok' | 'missing_code' | 'wrong_code' | 'reused_code' | 'locked';
  managerUserId: string | null;
  managerName: string;
  createdAt: string;
}

export interface AuditPage {
  data: AuditEntry[];
  total: number;
  page: number;
  pageSize: number;
}

/** One page of the audit log, newest first (at most 200 lines a page). */
export const loadAudit = (page: number, pageSize: number) => api<AuditPage>('GET', `/admin/manager-auth/audit?page=${page}&pageSize=${pageSize}`);

/** How each result and reason reads in the log. */
export const RESULT_LABELS: Record<AuditEntry['result'], string> = {
  accepted: 'تمت الموافقة',
  rejected: 'مرفوض',
  locked: 'موقوف مؤقتًا',
};

export const REASON_LABELS: Record<AuditEntry['reason'], string> = {
  ok: '',
  missing_code: 'بدون كود',
  wrong_code: 'كود غير صحيح',
  reused_code: 'كود مستخدم من قبل',
  locked: 'بعد 5 محاولات خاطئة',
};
