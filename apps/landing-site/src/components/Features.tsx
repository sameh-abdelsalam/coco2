import { motion } from 'motion/react';
import { featureGroups } from '../content';
import { FeatureIcon } from './FeatureIcon';

export function Features() {
  return (
    <section id="features" className="py-32 bg-white">
      <div className="page-wrap">
        <div className="text-center max-w-3xl mx-auto mb-20">
          <h2 className="text-4xl md:text-5xl mb-6 text-[#333333]">
            كل ما يحتاجه <span className="text-brand">متجرك</span> في مكان واحد
          </h2>
          <p className="text-[#555555] text-lg leading-relaxed">من أول زيارة للمتجر حتى وصول المبلغ إليك، دون جداول أو برامج متفرقة.</p>
        </div>
        <div className="space-y-16">
          {featureGroups.map((group) => (
            <div key={group.title}>
              <h3 className="text-2xl mb-8 text-[#333333] text-right">{group.title}</h3>
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
                {group.features.map((feature, idx) => (
                  <motion.div
                    key={feature.title}
                    initial={{ opacity: 0, y: 20 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: idx * 0.04 }}
                    className="bg-white p-8 border border-[#C8C8C8] shadow-sm hover:border-brand transition-colors text-right"
                  >
                    <div className="w-14 h-14 bg-brand-soft flex items-center justify-center mb-6">
                      <FeatureIcon feature={feature} className="w-7 h-7 text-brand" />
                    </div>
                    <h4 className="text-xl mb-3 text-[#333333]">{feature.title}</h4>
                    <p className="text-[#555555] leading-relaxed">{feature.description}</p>
                  </motion.div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
