// Three short promises under the hero, as glass cards with a big faint icon behind (owner, 2026-12-13 redesign).
import { highlights } from '../content';
import { FeatureIcon } from './FeatureIcon';
import { useLang } from '../i18n';

export function Highlights() {
  const { t } = useLang();
  return (
    <section className="py-20 mt-12">
      <div className="page-wrap grid md:grid-cols-3 gap-6">
        {highlights.map((item) => (
          <div
            key={item.title.ar}
            className="group relative overflow-hidden p-8 text-center bg-white/[0.04] border border-white/10 backdrop-blur-xl transition-[translate,border-color,box-shadow] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1 hover:border-brand/50 hover:shadow-[0_18px_40px_-12px_rgb(15_157_88/0.45)]"
          >
            <FeatureIcon
              feature={item}
              className="pointer-events-none absolute -bottom-8 -left-8 w-40 h-40 text-[#4ADE80] opacity-[0.06] transition-[scale,rotate,opacity] duration-1000 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:opacity-[0.12] group-hover:scale-110 group-hover:-rotate-6"
            />
            <span className="relative mx-auto mb-6 w-16 h-16 flex items-center justify-center bg-brand/15 border border-brand/40 shadow-[0_0_30px_-6px_rgb(15_157_88/0.6)]">
              <FeatureIcon feature={item} className="w-8 h-8 text-[#4ADE80]" />
            </span>
            <h3 className="relative text-xl mb-3 text-white">{t(item.title)}</h3>
            <p className="relative text-white/70 leading-relaxed text-sm">{t(item.description)}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
