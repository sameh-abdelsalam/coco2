import React, { useState, useEffect } from 'react';
import { Instagram, Facebook, Phone } from 'lucide-react';
import { getLiveStoreSettings, fetchLiveStoreSettings } from '../services/settingsService';

export const Footer: React.FC = () => {
  const [storeSettings, setStoreSettings] = useState(getLiveStoreSettings());

  useEffect(() => {
    const handleSettings = (e: any) => {
      if (e.detail) setStoreSettings(e.detail);
    };
    window.addEventListener('egy_settings_updated', handleSettings);
    fetchLiveStoreSettings().then((s) => {
      if (s) setStoreSettings(s);
    });
    return () => window.removeEventListener('egy_settings_updated', handleSettings);
  }, []);

  const socialIcons = [
    {
      id: 'instagram',
      label: 'Instagram',
      icon: (
        <Instagram className="w-4 h-4" />
      ),
    },
    {
      id: 'tiktok',
      label: 'TikTok',
      icon: (
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.298-.002.595.042.88.13V9.4a6.33 6.33 0 0 0-1-.08A6.34 6.34 0 0 0 3 15.66a6.34 6.34 0 0 0 10.81 4.48 6.3 6.3 0 0 0 1.93-4.48V8.62a8.19 8.19 0 0 0 4.85 1.57v-3.5z"/>
        </svg>
      ),
    },
    {
      id: 'facebook',
      label: 'Facebook',
      icon: (
        <Facebook className="w-4 h-4" />
      ),
    },
    {
      id: 'whatsapp',
      label: 'WhatsApp Support',
      icon: <Phone className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <footer id="footer" className="relative z-10 w-full pt-4 sm:pt-6 pb-3 border-t border-white/[0.08]">
      <div className="w-full">
        
        {/* Main Footer Links Columns */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-6 lg:gap-8 pb-4 sm:pb-6">
          
          {/* Brand Col */}
          <div className="lg:col-span-4 flex flex-col justify-start">
            <div className="flex items-center gap-2">
              <img src="/images/logo.png" alt="BigBoyz RC" className="w-7 h-7 object-contain rounded-md" />
              <span className="text-white font-bold text-base md:text-lg tracking-tight">
                {storeSettings.brandName || 'BigBoyz RC'}
              </span>
            </div>
            <p className="text-neutral-400 text-xs sm:text-[13px] leading-relaxed max-w-[280px] mt-2 sm:mt-3">
              المتجر المتخصص في توفير أحدث سيارات التحكم عن بعد اللاسلكية، سيارات الدريفت والرالي والشاحنات بمواصفات عالمية
            </p>

            {/* Social Icons */}
            <div className="flex items-center gap-3 mt-4 text-neutral-400">
              {socialIcons.map((item) => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  aria-label={item.label}
                  className="w-7 h-7 rounded-full bg-white/[0.04] hover:bg-[#d8f946] hover:text-black border border-white/[0.05] hover:border-[#d8f946] flex items-center justify-center text-neutral-300 transition-all cursor-pointer shadow-xs"
                >
                  {item.icon}
                </a>
              ))}
            </div>
          </div>

          {/* Nav Links Columns */}
          <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-3 gap-6 sm:gap-4">
            
            {/* Quick Navigation Column */}
            <div>
              <h4 className="text-white font-semibold text-xs sm:text-[13px] tracking-wide mb-2.5 sm:mb-3">
                تصفح الموقع
              </h4>
              <ul className="space-y-1.5 sm:space-y-2 text-xs text-neutral-400">
                <li><a href="#hero" className="hover:text-[#d8f946] transition-colors">الصفحة الرئيسية</a></li>
                <li><a href="#best-sellers" className="hover:text-[#d8f946] transition-colors">السيارات الأكثر مبيعاً</a></li>
                <li><a href="#categories" className="hover:text-[#d8f946] transition-colors">الفئات والتصنيفات</a></li>
                <li><a href="#about" className="hover:text-[#d8f946] transition-colors">من نحن</a></li>
              </ul>
            </div>

            {/* Customer Support Column */}
            <div>
              <h4 className="text-white font-semibold text-xs sm:text-[13px] tracking-wide mb-2.5 sm:mb-3">
                تواصل وطلب
              </h4>
              <ul className="space-y-1.5 sm:space-y-2 text-xs text-neutral-400">
                <li><a href="#contact" className="hover:text-[#d8f946] transition-colors">تواصل معنا</a></li>
                <li><a href="#contact" className="hover:text-[#d8f946] transition-colors">طرق الدفع والتوصيل</a></li>
                <li><a href="#contact" className="hover:text-[#d8f946] transition-colors">المعاينة والتجربة</a></li>
              </ul>
            </div>

            {/* Identity Column */}
            <div>
              <h4 className="text-white font-semibold text-xs sm:text-[13px] tracking-wide mb-2.5 sm:mb-3">
                هوية BigBoyz RC
              </h4>
              <ul className="space-y-1.5 sm:space-y-2 text-xs text-neutral-400">
                <li><a href="#about" className="hover:text-[#d8f946] transition-colors">سيارات لاسلكية بريميوم</a></li>
                <li><a href="#about" className="hover:text-[#d8f946] transition-colors">قطع غيار وصيانة متوفرة</a></li>
              </ul>
            </div>

          </div>

        </div>

        {/* Bottom Copyright */}
        <div className="pt-3 border-t border-white/[0.06] text-neutral-500 text-[11px] sm:text-xs flex flex-col sm:flex-row items-center justify-between gap-2">
          <p>جميع الحقوق محفوظة © BigBoyz RC 2026</p>
          <span className="text-[#d8f946] text-[11px] font-medium">صُنع بكل فخر وإتقان 🇪🇬</span>
        </div>

      </div>
    </footer>
  );
};
