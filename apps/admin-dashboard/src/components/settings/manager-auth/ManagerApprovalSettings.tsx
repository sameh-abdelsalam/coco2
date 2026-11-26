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

// The status is loaded when the settings page opens (prefetchApprovalStatus), so this tab opens
// with its content at once and its entrance plays like every other tab.
let cached: ManagerAuthStatus | null = null;

export async function prefetchApprovalStatus() {
  if (!isApiMode) return;
  try {
    cached = await loadManagerAuthStatus();
  } catch {
    // the tab loads it again when opened
  }
}

/** The steps that need a manager's authenticator code when a team member does them. */
function ProtectedActionsCard() {
  return (
    <SettingsCard title="العمليات التي تحتاج موافقة" hint="يتمها مالك المتجر مباشرة، ويحتاج عضو الفريق إلى كود من تطبيق المصادقة لدى المدير.">
      <ul className="text-xs text-[#17212F] space-y-1.5 list-disc pr-5">
        <li>رد المبالغ للعملاء.</li>
        <li>إعادة فتح طلب مغلق.</li>
        <li>حذف الطلبات والعملاء والمنتجات والسجلات.</li>
      </ul>
      <p className="text-xs text-[#526174] leading-relaxed">إذا لم يُربط تطبيق المصادقة، تبقى هذه العمليات لمالك المتجر وحده.</p>
    </SettingsCard>
  );
}

/**
 * Settings > تطبيق المصادقة. The owner links an authenticator app (Google Authenticator or similar)
 * and reads the approvals log; a team member sees how protected steps are approved. No owner PIN
 * since 2026-11-26. Works on the API only.
 */
export function ManagerApprovalSettings() {
  const [status, setStatus] = useState<ManagerAuthStatus | null>(cached);
  const [version, setVersion] = useState(0);
  const isOwner = currentUser()?.role === 'owner';

  const reload = useCallback(async () => {
    try {
      cached = await loadManagerAuthStatus();
      setStatus(cached);
      setVersion((v) => v + 1);
    } catch (e) {
      notify.error('تعذّر تحميل حالة تطبيق المصادقة', { description: errorMessage(e) });
    }
  }, []);

  useEffect(() => {
    if (isApiMode) void reload();
  }, [reload]);

  if (!isApiMode) {
    return (
      <SettingsCard title="تطبيق المصادقة">
        <p className="text-xs text-[#526174] leading-relaxed">ربط تطبيق المصادقة وسجل الموافقات يعملان عند تشغيل اللوحة على الخادم.</p>
      </SettingsCard>
    );
  }
  if (!status) {
    return (
      <SettingsCard title="تطبيق المصادقة">
        <div className="flex justify-center py-6">
          <DotsSpinner />
        </div>
      </SettingsCard>
    );
  }
  if (!isOwner) {
    return (
      <>
        <SettingsCard title="تطبيق المصادقة" aside={<StatusPill ok={status.enabled} okText="مربوط" badText="غير مربوط" />}>
          <p className="text-xs text-[#526174] leading-relaxed">
            {status.enabled
              ? 'العمليات المحمية تحتاج كودًا من تطبيق المصادقة لدى المدير.'
              : 'لم يُربط تطبيق المصادقة بعد، فالعمليات المحمية متاحة لمالك المتجر فقط.'}
          </p>
        </SettingsCard>
        <ProtectedActionsCard />
      </>
    );
  }
  return (
    <>
      <LinkAppCard status={status} onChanged={() => void reload()} />
      <ProtectedActionsCard />
      <AuditLogCard refreshKey={version} />
    </>
  );
}
