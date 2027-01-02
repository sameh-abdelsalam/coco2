import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Lightbulb, Settings, Workflow, type LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { SectionActions } from '@/components/common/form';
import { ConnectFirst, NeedsConnection, type Need } from '@/components/common/NeedsConnection';
import { currentUser } from '@/lib/api/session';
import type { Section } from '@/lib/section-save';

const Group = createContext<{ locked: boolean; asked: string | null }>({ locked: false, asked: null });

/**
 * The settings of one page (owner, 2027-01-02): one open card for each question, each with its own
 * save; `?step=<id>` brings a card on screen from a link. `need` locks them all behind one notice.
 * Only the owner saves settings, so a team member sees one line instead (`team` for settings its team
 * members save too).
 */
export function SettingsSteps({ team = false, need, children }: { team?: boolean; need?: Need; children: ReactNode }) {
  const [params] = useSearchParams();
  if (!team && currentUser()?.role !== 'owner')
    return (
      <Card icon={Settings} title="الإعدادات" description="إعدادات هذه الصفحة.">
        <p className="text-xs text-[var(--c-text-2)]">هذه الإعدادات متاحة لمالك المتجر فقط.</p>
      </Card>
    );
  return (
    <Group.Provider value={{ locked: !!need, asked: params.get('step') }}>
      <div className="space-y-3">
        {need && <ConnectFirst {...need} />}
        {children}
      </div>
    </Group.Provider>
  );
}

/** One question: its fields, an example, what it affects, and its own save. */
export function SettingsStep({
  id,
  icon,
  title,
  description,
  example,
  affects,
  section,
  need,
  locked = false,
  children,
}: {
  id: string;
  icon: LucideIcon;
  title: string;
  description: string;
  example?: string;
  /** Left out when each part of the card says its own. */
  affects?: string;
  /** Its save; none when what is inside saves itself (a domain, a link). */
  section?: Section;
  /** What must be on before this card works. */
  need?: Need;
  /** Not editable now, with its reason said elsewhere (its settings are not read yet). */
  locked?: boolean;
  children: ReactNode;
}) {
  const group = useContext(Group);
  const box = useRef<HTMLElement>(null);
  const asked = group.asked === id;
  useEffect(() => {
    if (asked) box.current?.scrollIntoView({ block: 'start' });
  }, [asked]);
  const off = locked || group.locked || !!need;
  return (
    <Card icon={icon} title={title} description={description} containerRef={box}>
      <NeedsConnection need={group.locked ? undefined : need} locked={off}>
        {children}
        {affects && <SettingFacts example={example} affects={affects} />}
      </NeedsConnection>
      {!off && section && <SectionActions section={section} />}
    </Card>
  );
}

/** A heading over one part of a card whose parts are saved together (the store's data). */
export const SubHead = ({ children }: { children: ReactNode }) => (
  <h3 className="pt-1 pb-1.5 border-b border-[var(--c-brand)]/30 text-sm font-bold text-[var(--c-brand)]">{children}</h3>
);

/** The example of a setting and what it affects, under its fields. */
export const SettingFacts = ({ example, affects }: { example?: string; affects: string }) => (
  <div className="space-y-1.5 text-xs text-[var(--c-text-2)]">
    {example && <Line icon={Lightbulb} name="مثال" text={example} />}
    <Line icon={Workflow} name="يؤثر على" text={affects} />
  </div>
);

/** The icon is as tall as two lines and the text wraps under its name, so a second line leaves no gap (owner, 2026-12-26). */
const Line = ({ icon: Icon, name, text }: { icon: LucideIcon; name: string; text: string }) => (
  <div className="flex items-center gap-2 leading-relaxed">
    <Icon className="w-7 h-7 shrink-0 text-[var(--c-brand)]" strokeWidth={1.5} aria-hidden />
    <p className="min-w-0">
      <span className="text-[var(--c-text)]">{name}: </span>
      {text}
    </p>
  </div>
);
