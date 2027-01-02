import { Globe } from 'lucide-react';
import { SettingsStep, SettingsSteps } from '@/components/common/SettingsSteps';
import { useStoreDomain } from '@/lib/api/domain-api';
import { CustomDomainPanel } from './CustomDomainPanel';

/** Settings > الدومين الخاص: it saves itself through its own route. */
export function DomainPage() {
  const { domain, setDomain } = useStoreDomain();
  return (
    <SettingsSteps>
      <SettingsStep
        id="domain"
        icon={Globe}
        title="الدومين الخاص"
        description="هل لديك دومين باسم متجرك؟"
        example="بعد ربط mystore.com يفتح المتجر منه بدل الرابط الأساسي."
        affects="العنوان الذي يراه العميل في المتصفح وفي الرسائل المرسلة إليه."
      >
        <CustomDomainPanel domain={domain} setDomain={setDomain} />
      </SettingsStep>
    </SettingsSteps>
  );
}
