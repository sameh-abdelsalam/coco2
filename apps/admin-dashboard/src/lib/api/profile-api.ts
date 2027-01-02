import { api } from '@/lib/api/client';

/** The signed-in member's own account card (`GET /auth/profile`), shown in settings only. */
export interface Profile {
  name: string;
  phone: string;
  email: string;
  role: 'owner' | 'employee';
  number: string;
  storeName: string;
  storeLink: string;
  createdAt: string;
}

export const fetchProfile = () => api<Profile>('GET', '/auth/profile');

/** A new account email (contact and invoices), with the current password: a 6-digit code goes to it, and the code saves it. */
export const changeEmail = (currentPassword: string, email: string) => api<{ message: string; sentTo: string }>('POST', '/auth/email/change', { currentPassword, email });
export const confirmEmail = (code: string) => api<{ message: string; email: string }>('POST', '/auth/email/confirm', { code });

/** A new password with the current one. */
export const changePassword = (currentPassword: string, newPassword: string) => api<{ message: string }>('POST', '/auth/password/change', { currentPassword, newPassword });

/** Forgot the current password: a 6-digit WhatsApp code to the sign-in mobile, then the code with the new password. */
export const sendResetCode = (phone: string) => api<{ message: string }>('POST', '/auth/password/start', { phone });
export const resetWithCode = (phone: string, code: string, password: string) => api<{ message: string }>('POST', '/auth/password/reset', { phone, code, password });
