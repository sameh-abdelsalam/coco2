import { User } from 'lucide-react';
import { useLastSeen } from '@/lib/last-seen';
import React, { useEffect } from 'react';
import { Card } from '@/components/ui/card';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { fetchProfile, type Profile } from '@/lib/api/profile-api';
import { formatCairoTime } from '@/lib/order-dates';
import { notify } from '@/lib/notify';
import { AccountChangeCards } from '@/components/settings/AccountChangeCards';

const ROLE_LABEL: Record<Profile['role'], string> = { owner: 'مالك المتجر', employee: 'عضو في فريق العمل' };

/** The signed-in account's own data, shown only; the email and password change below it (owner, 2026-12-03). */
export const ProfileSettings: React.FC = () => {
  const seen = useLastSeen('profile', fetchProfile, { areas: ['profile'] });
  const p: Profile | null = seen.data;
  const failed = seen.data ? '' : seen.error;
  useEffect(() => {
    if (seen.error) notify.error('تعذّر تحميل البيانات الشخصية', { description: seen.error });
  }, [seen.error]);

  const rows: [string, string][] = p
    ? [
        ['الاسم', p.name],
        ['رقم الموبايل', p.phone],
        ['البريد الإلكتروني', p.email || '-'],
        ['الدور', ROLE_LABEL[p.role] ?? p.role],
        ['رقم الحساب', p.number || '-'],
        ['المتجر', p.storeName || '-'],
        ['رابط المتجر', p.storeLink || '-'],
        ['تاريخ إنشاء الحساب', p.createdAt ? formatCairoTime(p.createdAt, { dateStyle: 'long' }) : '-'],
      ]
    : [];

  return (
    <>
      <Card icon={User} title="البيانات الشخصية" description="بيانات الحساب المسجل به الدخول الآن.">
        {failed ? (
          <p className="text-xs text-[var(--c-text-2)]">{failed}</p>
        ) : !p ? (
          <div className="flex justify-center py-6">
            <DotsSpinner />
          </div>
        ) : (
          <dl className="divide-y divide-[var(--c-line)] border border-[var(--c-line)] rounded-control">
            {rows.map(([label, value]) => (
              <div key={label} className="grid grid-cols-[10rem_1fr] gap-3 px-3 py-2.5 text-sm">
                <dt className="font-medium text-[var(--c-text-2)]">{label}</dt>
                <dd className="text-[var(--c-text)] min-w-0 break-words">
                  <bdi>{value}</bdi>
                </dd>
              </div>
            ))}
          </dl>
        )}
      </Card>
      {p && <AccountChangeCards phone={p.phone} onEmailChanged={(email) => setP({ ...p, email })} />}
    </>
  );
};
