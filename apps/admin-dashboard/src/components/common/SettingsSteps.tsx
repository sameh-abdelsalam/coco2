import { createContext, useContext, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Lightbulb, Settings, Workflow, type LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { StatusNote } from '@/components/data-table/status-note';
import { SectionActions } from '@/components/common/form';
import { NeedsConnection } from '@/components/common/NeedsConnection';
import { currentUser } from '@/lib/api/session';
import type { Section } from '@/lib/section-save';
import { useUnsaved } from '@/lib/unsaved';

const Steps = createContext<{ open: string | null; toggle: (id: string) => void } | null>(null);

/**
 * The settings tab of a page (owner, 2026-12-25): its settings as steps on one page, one open at a
 * time, so nothing is reached by moving between pages. `first` is open at first; `?step=<id>` opens
 * another from a link. Only the owner saves settings, so a team member sees one line instead
 * (`team` for a page whose settings its team members save too: the abandoned carts).
 */
export function SettingsSteps({ first, team = false, children }: { first: string; team?: boolean; children: ReactNode }) {
  const [params] = useSearchParams();
  const asked = params.get('step');
  const [open, setOpen] = useState<string | null>(asked ?? first);
  const [seen, setSeen] = useState(asked);
  if (asked !== seen) {
    setSeen(asked);
    if (asked) setOpen(asked);
  }
  if (!team && currentUser()?.role !== 'owner')
    return (
      <Card icon={Settings} title="الإعدادات" description="إعدادات هذه الصفحة.">
        <p className="text-xs text-[var(--c-text-2)]">هذه الإعدادات متاحة لمالك المتجر فقط.</p>
      </Card>
    );
  return (
    <Steps.Provider value={{ open, toggle: (id) => setOpen((o) => (o === id ? null : id)) }}>
      <div className="space-y-3">{children}</div>
    </Steps.Provider>
  );
}

/**
 * One step: closed, its head says what is chosen now (`value`); open, it holds the question, an
 * example, what it affects, and its own save. An edit left unsaved shows on the closed head too.
 */
export function SettingsStep({
  id,
  icon,
  title,
  description,
  value,
  example,
  affects,
  section,
  locked = false,
  children,
}: {
  id: string;
  icon: LucideIcon;
  title: string;
  description: string;
  /** What is chosen now, in a few words. */
  value: string;
  example?: string;
  affects: string;
  /** Its save; none when what is inside saves itself (a domain, a link). */
  section?: Section;
  /** Readable but not editable: what it works through is not connected yet. */
  locked?: boolean;
  children: ReactNode;
}) {
  const steps = useContext(Steps);
  const open = steps?.open === id;
  useUnsaved(!!section?.dirty); // closed too, when its save row is not on the page
  return (
    <Card
      icon={icon}
      title={title}
      description={description}
      open={open}
      onToggle={() => steps?.toggle(id)}
      aside={section?.dirty ? <StatusNote tone="waiting" text="تعديلات لم تُحفظ بعد" /> : <span className="text-xs font-medium text-[var(--c-brand)]">{value}</span>}
    >
      <NeedsConnection ok={!locked}>{children}</NeedsConnection>
      <SettingFacts example={example} affects={affects} />
      {!locked && section && <SectionActions section={section} />}
    </Card>
  );
}

/** The example of a setting and what it affects, under its fields. */
export const SettingFacts = ({ example, affects }: { example?: string; affects: string }) => (
  <dl className="space-y-1.5 text-xs text-[var(--c-text-2)]">
    {example && <Line icon={Lightbulb} name="مثال" text={example} />}
    <Line icon={Workflow} name="يؤثر على" text={affects} />
  </dl>
);

/** The icon is as tall as two lines and the text wraps under its name, so a second line leaves no gap (owner, 2026-12-26). */
const Line = ({ icon: Icon, name, text }: { icon: LucideIcon; name: string; text: string }) => (
  <div className="flex items-center gap-2 leading-relaxed">
    <Icon className="w-7 h-7 shrink-0 text-[var(--c-brand)]" strokeWidth={1.5} aria-hidden />
    <div className="min-w-0">
      <dt className="inline text-[var(--c-text)]">{name}: </dt>
      <dd className="inline">{text}</dd>
    </div>
  </div>
);
