import React from 'react';
import { ChartColumn, Lightbulb } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { StatusNote } from '@/components/data-table';
import { Stat } from '@/components/common/ModulePage';
import { ReportTable } from '@/components/dashboard/ReportTable';
import type { WATemplate } from '@/lib/api/whatsapp-api';

type Group = { title: string; list: WATemplate[] };

const count = (list: WATemplate[], ...s: WATemplate['status'][]) => list.filter((t) => s.includes(t.status)).length;

/** What to do for each Meta answer that is not an approval. */
const ADVICE: Partial<Record<WATemplate['status'], { tone: 'waiting' | 'danger'; tip: string }>> = {
  PENDING: { tone: 'waiting', tip: 'مراجعة Meta تستغرق عادة من دقائق إلى 24 ساعة، ولا يلزم أي إجراء.' },
  MISSING: { tone: 'waiting', tip: 'لم تصل إلى Meta بعد: اضغط «إرسال إلى Meta للمراجعة» في بطاقة الرسالة.' },
  REJECTED: {
    tone: 'danger',
    tip: 'لا يصل العميل هذه الرسالة حتى تُعتمد، وبقية الرسائل تعمل كالمعتاد. لإعادة صياغتها تواصل مع دعم كوكو أوردرز.',
  },
  PAUSED: {
    tone: 'danger',
    tip: 'أوقفتها Meta لأن عملاء حظروا الرقم أو أبلغوا عنه بعدها. تعود عادة بعد ساعات، وتكرار الإيقاف قد يوقفها نهائيًا؛ أرسل الرسائل لمن طلب فعلًا وقلل رسائل التسويق.',
  },
};

/**
 * Meta's answer on every message at a glance (owner, 2026-12-14): how many were approved, are waiting
 * or were refused in each card, then every message that needs attention with its reason and what to do.
 */
export const TemplatesSummary: React.FC<{ groups: Group[] }> = ({ groups }) => {
  const all = groups.flatMap((g) => g.list);
  const attention = all.filter((t) => ADVICE[t.status]);
  return (
    <>
      <Card icon={ChartColumn} title="ملخص القوالب" description="عدد القوالب المعتمدة والمنتظرة والمرفوضة من Meta في كل نوع.">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <Stat label="كل القوالب" value={all.length} />
          <Stat label="معتمدة" value={count(all, 'APPROVED')} />
          <Stat label="تنتظر المراجعة" value={count(all, 'PENDING', 'MISSING', '')} />
          <Stat label="مرفوضة أو متوقفة" value={count(all, 'REJECTED', 'PAUSED')} tone={count(all, 'REJECTED', 'PAUSED') ? 'text-rose-700' : undefined} />
        </div>
        <ReportTable
          headers={['النوع', 'معتمدة', 'تنتظر', 'مرفوضة', 'متوقفة']}
          rows={groups.map((g) => [
            g.title,
            `${count(g.list, 'APPROVED')} من ${g.list.length}`,
            count(g.list, 'PENDING', 'MISSING', ''),
            count(g.list, 'REJECTED'),
            count(g.list, 'PAUSED'),
          ])}
        />
      </Card>
      {attention.length > 0 && (
        <Card icon={Lightbulb} title="قوالب تحتاج انتباهك" description="سبب كل قالب لم يُعتمد بعد، وما يمكن فعله.">
          <div className="space-y-2">
            {attention.map((t) => {
              const a = ADVICE[t.status]!;
              return (
                <div key={t.key} className="rounded-container border border-[var(--c-line)] bg-[var(--c-surface-2)] p-3 space-y-1.5">
                  <p className="text-sm font-medium text-[var(--c-text)]">{t.title}</p>
                  {t.reason && <StatusNote tone="danger" text={`السبب من Meta: ${t.reason}`} />}
                  <StatusNote tone={a.tone} text={a.tip} />
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </>
  );
};
