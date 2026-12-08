import { BookOpen, ExternalLink } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { CopyField } from '@/components/common/CopyField';
import { docsUrl } from './AiToolsCard';

/**
 * The open design guide (owner, 2026-12-08: reachable wherever the merchant designs): every part of
 * the store an AI tool can change, the data it can show and the safety rules. Any AI model reads it.
 */
export function AiDocsCard() {
  const url = docsUrl();
  return (
    <Card icon={BookOpen} title="دليل التصميم بالذكاء الاصطناعي" description="صفحة مفتوحة تشرح لأي أداة ذكاء اصطناعي كيف تصمم متجرك وصفحات الهبوط، وما البيانات المتاحة لها.">
      <p className="text-xs text-[#555555]">أعطِ الأداة هذا الرابط مع طلبك، أو افتحه لتعرف ما يمكن تغييره.</p>
      <CopyField value={url} label="رابط الدليل" />
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="motion-micro motion-press inline-flex items-center gap-1.5 h-10 px-3 rounded-control text-xs border border-[#C8C8C8] text-[#333333] hover:border-[#A8A8A8]"
      >
        <ExternalLink className="w-3.5 h-3.5" />
        فتح الدليل
      </a>
    </Card>
  );
}
