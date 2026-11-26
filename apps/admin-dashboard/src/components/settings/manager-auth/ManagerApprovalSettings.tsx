import { useCallback, useEffect, useState } from 'react';
import { SettingsCard } from '@/components/settings/SettingsCard';
import { StatusPill } from '@/components/common/StatusPill';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { errorMessage, isApiMode } from '@/lib/api/client';
import { currentUser } from '@/lib/api/session';
import { loadManagerAuthStatus, type ManagerAuthStatus } from '@/lib/api/manager-auth-api';
import { notify } from '@/lib/notify';
import { LinkAppCard } from './LinkAppCard';
import { AuditLogCard } from './AuditLogCard';

/**
 * Settings > موافقة المدير. The owner links an authenticator app and reads the audit log; an
 * employee only sees how protected actions are approved. Works on the API only.
 */
export function ManagerApprovalSettings() {
  const [status, setStatus] = useState<ManagerAuthStatus | null>(null);
  const [version, setVersion] = useState(0);
  const isOwner = currentUser()?.role === 'owner';

  const reload = useCallback(async () => {
    try {
      setStatus(await loadManagerAuthStatus());
      setVersion((v) => v + 1);
    } catch (e) {
      notify.error('تعذّر تحميل حالة موافقة المدير', { description: errorMessage(e) });
    }
  }, []);

  useEffect(() => {
    if (isApiMode) void reload();
  }, [reload]);

  if (!isApiMode) {
    return (
      <SettingsCard title="موافقة المدير">
        <p className="text-xs text-[#526174] leading-relaxed">ربط تطبيق المصادقة وسجل الموافقات يعملان عند تشغيل اللوحة على الخادم. في وضع البيانات التجريبية تبقى الموافقة بالرقم السري لصاحب المتجر.</p>
      </SettingsCard>
    );
  }
  if (!status) {
    return (
      <div className="flex justify-center py-10">
        <DotsSpinner />
      </div>
    );
  }
  if (!isOwner) {
    return (
      <SettingsCard title="موافقة المدير" aside={<StatusPill ok={status.enabled} okText="بكود المدير" badText="بالرقم السري" />}>
        <p className="text-xs text-[#526174] leading-relaxed">
          {status.enabled
            ? 'الإجراءات المحمية (الحذف ورد المبلغ وإعادة فتح الطلب) تحتاج كودًا من تطبيق المصادقة لدى المدير.'
            : 'الإجراءات المحمية (الحذف ورد المبلغ وإعادة فتح الطلب) تحتاج الرقم السري لصاحب المتجر.'}
        </p>
      </SettingsCard>
    );
  }
  return (
    <>
      <LinkAppCard status={status} onChanged={() => void reload()} />
      <AuditLogCard refreshKey={version} />
    </>
  );
}
