import type { Policy, PolicySection } from '../privacy-content';
import { POLICY_EMAIL } from '../privacy-content';
import { CheckCircle2, FileText } from 'lucide-react';
import { withBrand } from './BrandName';
import { policyIcon } from './PolicyIcon';
import { useLang } from '../i18n';

export function Text({ text }: { text: string }) {
  const [before, after] = text.split(POLICY_EMAIL);
  if (after === undefined) return <>{withBrand(text)}</>;
  return (
    <>
      {withBrand(before)}
      <a href={`mailto:${POLICY_EMAIL}`} className="text-brand-dark underline" dir="ltr">
        {POLICY_EMAIL}
      </a>
      {withBrand(after)}
    </>
  );
}

export function Section({ section }: { section: PolicySection }) {
  const Icon = policyIcon(section.title);
  return (
    <div className="p-6 md:p-7 bg-white border border-[#C8C8C8] space-y-4">
      <h2 className="flex items-center gap-3 text-xl text-[#333333]">
        <span className="w-10 h-10 shrink-0 flex items-center justify-center bg-brand-soft border border-brand/30 text-brand">
          <Icon className="w-5 h-5" />
        </span>
        {section.title}
      </h2>
      {section.paragraphs?.map((p) => (
        <p key={p} className="text-[#555555] leading-relaxed">
          <Text text={p} />
        </p>
      ))}
      {section.items && (
        <ul className="space-y-3 text-[#555555] leading-relaxed">
          {section.items.map((item) => (
            <li key={item.text} className="flex items-start gap-3">
              <CheckCircle2 className="w-4 h-4 mt-1 shrink-0 text-brand" />
              <span>
                {item.label && <span className="text-[#333333]">{item.label} </span>}
                <Text text={item.text} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {section.after?.map((p) => (
        <p key={p} className="text-[#555555] leading-relaxed">
          <Text text={p} />
        </p>
      ))}
    </div>
  );
}

export function PolicyBlock({ policy, extra }: { policy: Policy; extra?: PolicySection }) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-4 mb-2">
        <span className="w-14 h-14 shrink-0 flex items-center justify-center bg-brand/15 border border-brand/40 text-[#4ADE80] shadow-[0_0_30px_-6px_rgb(15_157_88/0.6)]">
          <FileText className="w-7 h-7" />
        </span>
        <div>
          <h1 className="text-3xl md:text-4xl text-[#333333]">{policy.title}</h1>
          <p className="mt-2 inline-block px-3 py-1 text-xs text-[#737373] border border-[#C8C8C8]">{policy.updated}</p>
        </div>
      </div>
      <div className="p-6 md:p-7 bg-brand-soft border border-brand/30 space-y-3">
        {policy.intro.map((p) => (
          <p key={p} className="text-[#555555] leading-relaxed">
            <Text text={p} />
          </p>
        ))}
      </div>
      {policy.sections.map((s) => (
        <Section key={s.title} section={s} />
      ))}
      {extra && <Section section={extra} />}
    </div>
  );
}

export function PolicyPageView({ ar, en, extraEn }: { ar: Policy; en: Policy; extraEn?: PolicySection }) {
  const { lang } = useLang();
  return (
    <div className="px-3 md:px-6 pb-24 space-y-12">
      {/* Only the chosen language (owner, 2026-12-13); English adds its extra section. */}
      {lang === 'ar' ? <PolicyBlock policy={ar} /> : <PolicyBlock policy={en} extra={extraEn} />}
    </div>
  );
}
