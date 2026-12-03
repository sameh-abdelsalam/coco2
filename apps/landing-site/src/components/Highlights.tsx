import { highlights } from '../content';
import { FeatureIcon } from './FeatureIcon';

export function Highlights() {
  return (
    <section className="py-24 bg-[#000000] text-white mt-12">
      <div className="page-wrap">
        <div className="grid md:grid-cols-3 gap-12 text-right">
          {highlights.map((item) => (
            <div key={item.title}>
              <div className="bg-white/10 w-16 h-16 flex items-center justify-center mb-6">
                <FeatureIcon feature={item} className="text-[#4ADE80] w-8 h-8" />
              </div>
              <h3 className="text-2xl mb-4">{item.title}</h3>
              <p className="text-white/75 leading-relaxed">{item.description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
