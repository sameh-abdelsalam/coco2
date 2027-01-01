import * as m from 'motion/react-m';
import { featureGroups } from '../content';
import { FeatureIcon } from './FeatureIcon';
import { kashida, kashidaParts } from '../kashida';
import { useLang } from '../i18n';
import { PhoneDeck } from './PhoneDeck';

export function Features() {
  const { t } = useLang();
  return (
    <section id="features" className="py-14 sm:py-32 bg-white">
      <div className="page-wrap">
        <div className="text-center mb-8 sm:mb-20">
          <h2 className="section-title text-4xl md:text-5xl md:whitespace-nowrap mb-6 text-[#333333]">
            {kashida(t({ ar: 'كل اللي يحتاجه', en: 'Everything your' }))} <span className="text-brand">{t({ ar: 'متجرك', en: 'store' })}</span>
            {' ' + t({ ar: 'في مكان واحد', en: 'needs, in one place' })}
          </h2>
          <p className="text-[#555555] text-lg leading-relaxed max-w-3xl mx-auto">
            {kashidaParts(
              t({
                ar: 'أدوات بتساعدك في كل خطوة، من زيارة العميل لمتجرك لحد ما المبلغ يوصل لحسابك',
                en: 'From the first store visit until the amount reaches you, with no spreadsheets or scattered tools',
              }),
            )}
          </p>
        </div>
        <div className="space-y-6 sm:space-y-10">
          {featureGroups.map((group, gi) => (
            <div key={group.title.ar}>
              {/* A white line, edge to edge (110vw so its tilted ends still reach the edges), between one main feature and the next, tilting one way then the other (owner, 2026-12-13). */}
              {gi > 0 && <div aria-hidden className={`mx-[calc(50%-55vw)] mb-6 sm:mb-10 h-px w-[110vw] bg-white/70 ${gi % 2 ? 'rotate-2' : '-rotate-2'}`} />}
              {/* Every group has 6 features: its title (plain white text, no box; owner 2026-12-13) stands beside both rows (on tablets it is a full row above them).
                  On phones the title is a slim bar and the six cards are one row swiped sideways (.phone-row). */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[0.6fr_1fr_1fr_1fr] sm:gap-6">
                <div className="sm:col-span-2 lg:col-span-1 lg:row-span-2 py-1 flex sm:flex-col items-center justify-center gap-2 text-center">
                  <group.icon className="w-6 h-6 text-brand" />
                  <h3 className="text-xl leading-snug text-white">{t(group.title)}</h3>
                </div>
                <div className="phone-row sm:contents">
                  {group.features.map((feature, idx) => (
                    <m.div
                      key={feature.title.ar}
                      initial={{ opacity: 0, y: 20 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true }}
                      transition={{ delay: idx * 0.04 }}
                      className="group relative overflow-hidden flex flex-col justify-center bg-white p-5 sm:p-6 border border-[#C8C8C8] shadow-sm text-center bg-origin-border bg-[linear-gradient(160deg,transparent,#000_65%)] transition-[translate,border-color,box-shadow] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1 hover:border-brand/60 data-[inview=true]:border-brand/60"
                    >
                      {/* Big see-through icon in the card background (owner, 2026-12-13); fainter and slightly blurred, on a mostly black card (owner, 2027-01-01). */}
                      <FeatureIcon
                        feature={feature}
                        className="pointer-events-none absolute -bottom-6 -left-6 w-36 h-36 text-brand blur-[2px] opacity-[0.04] transition-[scale,rotate,opacity] duration-1000 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:opacity-[0.09] group-hover:scale-110 group-hover:-rotate-6 group-data-[inview=true]:opacity-[0.09] group-data-[inview=true]:scale-110 group-data-[inview=true]:-rotate-6"
                      />
                      {/* A green line grows along the top edge on hover. */}
                      <span className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-brand origin-right scale-x-0 transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-x-100 group-data-[inview=true]:scale-x-100" />
                      <h4 className="relative text-xl mb-3 text-[#333333] transition-colors duration-500 group-hover:text-brand group-data-[inview=true]:text-brand flex items-center justify-center gap-2">
                        <FeatureIcon feature={feature} className="w-5 h-5 shrink-0 text-brand" />
                        {kashida(t(feature.title))}
                      </h4>
                      <p className="relative mx-auto max-w-xs text-center text-balance text-[#555555] leading-relaxed">{kashida(t(feature.description))}</p>
                    </m.div>
                  ))}
                </div>
                <PhoneDeck />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
