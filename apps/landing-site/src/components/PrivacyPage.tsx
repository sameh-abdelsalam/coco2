// Privacy policy page: the Arabic policy, then the English one with the Google user data section.
// The text lives in src/privacy-content.ts.
import { googleDataSection, POLICY_EMAIL, privacyAr, privacyEn, type Policy, type PolicySection } from "../privacy-content";
import { withBrand } from "./BrandName";

// Plain text, with the email turned into a link and «كوكو أوردرز» styled like the logo.
function Text({ text }: { text: string }) {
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

function Section({ section }: { section: PolicySection }) {
  return (
    <section className="space-y-3">
      <h2 className="text-xl text-[#333333] pb-2 border-b border-brand/30">{section.title}</h2>
      {section.paragraphs?.map((p) => (
        <p key={p} className="text-[#555555] leading-relaxed"><Text text={p} /></p>
      ))}
      {section.items && (
        <ul className="list-disc ps-6 space-y-2 text-[#555555] leading-relaxed">
          {section.items.map((item) => (
            <li key={item.text}>
              {item.label && <span className="text-[#333333]">{item.label} </span>}
              <Text text={item.text} />
            </li>
          ))}
        </ul>
      )}
      {section.after?.map((p) => (
        <p key={p} className="text-[#555555] leading-relaxed"><Text text={p} /></p>
      ))}
    </section>
  );
}

function PolicyBlock({ policy, extra }: { policy: Policy; extra?: PolicySection }) {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl md:text-4xl text-[#333333] mb-2">{policy.title}</h1>
        <p className="text-sm text-[#737373]">{policy.updated}</p>
      </div>
      {policy.intro.map((p) => (
        <p key={p} className="text-[#555555] leading-relaxed"><Text text={p} /></p>
      ))}
      {policy.sections.map((s) => (
        <Section key={s.title} section={s} />
      ))}
      {extra && <Section section={extra} />}
    </div>
  );
}

export function PrivacyPage() {
  return (
    <div className="page-wrap pb-24 space-y-8">
      <div className="bg-white border border-[#C8C8C8] shadow-sm p-8 md:p-12 text-right">
        <PolicyBlock policy={privacyAr} />
      </div>
      <div lang="en" dir="ltr" className="bg-[#F4FBF7] border border-[#C8C8C8] p-8 md:p-12 text-left">
        <PolicyBlock policy={privacyEn} extra={googleDataSection} />
      </div>
    </div>
  );
}
