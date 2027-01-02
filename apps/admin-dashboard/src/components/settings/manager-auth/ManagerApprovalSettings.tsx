import { ShieldAlert, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { StatusPill } from '@/components/common/StatusPill';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { remember, useLastSeen } from '@/lib/last-seen';
import { currentUser } from '@/lib/api/session';
import { loadManagerAuthStatus } from '@/lib/api/manager-auth-api';
import { LinkAppCard } from './LinkAppCard';
import { AuditLogCard } from './AuditLogCard';

// The status is loaded when the settings page opens (prefetchApprovalStatus), so this tab opens
// with its content at once and its entrance plays like every other tab.
const KEY = 'approval-status';

export async function prefetchApprovalStatus() {
  try {
    remember(KEY, await loadManagerAuthStatus());
  } catch {
    // the tab loads it again when opened
  }
}

/** The steps that need a manager's authenticator code when a team member does them. */
function ProtectedActionsCard() {
  return (
    <Card icon={ShieldAlert} title="العمليات التي تحتاج موافقة" description="يتمها مالك المتجر مباشرة، ويحتاج عضو الفريق إلى كود من تطبيق المصادقة لدى المدير.">
      <ul className="text-xs text-[var(--c-text)] space-y-1.5 list-disc pr-5">
        <li>رد المبالغ للعملاء.</li>
        <li>إعادة فتح طلب مغلق.</li>
        <li>حذف الطلبات والعملاء والمنتجات والسجلات.</li>
        <li>إضافة أعضاء الفريق وتعديلهم وحذفهم، وإلغاء ربط التطبيق: بعد الربط تحتاج الكود من مالك المتجر أيضًا.</li>
      </ul>
      <p className="text-xs text-[var(--c-text-2)] leading-relaxed">إذا لم يُربط تطبيق المصادقة، تبقى هذه العمليات لمالك المتجر وحده.</p>
    </Card>
  );
}

/**
 * Settings > تطبيق المصادقة. The owner links an authenticator app (Google Authenticator or similar)
 * and reads the approvals log; a team member sees how protected steps are approved. No owner PIN
 * since 2026-11-26. Works on the API only.
 */
export function ManagerApprovalSettings() {
  const [version, setVersion] = useState(0);
  const { data: status, error: failed } = useLastSeen(KEY, loadManagerAuthStatus, { again: version });
  const reload = () => setVersion((v) => v + 1);
  const isOwner = currentUser()?.role === 'owner';

  if (!status) {
    return (
      <Card icon={Smartphone} title="تطبيق المصادقة" description="التطبيق الذي يعطي المدير كود الموافقة على العمليات الحساسة.">
        {failed ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs text-rose-700">تعذّر تحميل حالة تطبيق المصادقة. {failed}</p>
            <button type="button" onClick={reload} className="motion-micro text-xs font-bold text-[var(--c-brand)] cursor-pointer">
              حاول مرة أخرى
            </button>
          </div>
        ) : (
          <div className="flex justify-center py-6">
            <DotsSpinner />
          </div>
        )}
      </Card>
    );
  }
  if (!isOwner) {
    return (
      <>
        <Card
          icon={Smartphone}
          title="تطبيق المصادقة"
          description="التطبيق الذي يعطي المدير كود الموافقة على العمليات الحساسة."
          aside={<StatusPill ok={status.enabled} okText="مربوط" badText="غير مربوط" />}
        >
          <p className="text-xs text-[var(--c-text-2)] leading-relaxed">
            {status.enabled ? 'العمليات المحمية تحتاج كودًا من تطبيق المصادقة لدى المدير.' : 'لم يُربط تطبيق المصادقة بعد، فالعمليات المحمية متاحة لمالك المتجر فقط.'}
          </p>
        </Card>
        <ProtectedActionsCard />
      </>
    );
  }
  return (
    <>
      <LinkAppCard status={status} onChanged={reload} />
      <ProtectedActionsCard />
      <AuditLogCard refreshKey={version} />
    </>
  );
}
