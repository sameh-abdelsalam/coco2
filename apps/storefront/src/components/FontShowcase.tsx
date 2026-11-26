import React, { useState } from 'react';
import { Type, ArrowLeft, Sliders, Check, Copy } from 'lucide-react';

interface FontShowcaseProps {
  onBack: () => void;
}

export const FontShowcase: React.FC<FontShowcaseProps> = ({ onBack }) => {
  const [customArText, setCustomArText] = useState('مع فودافون مصر، استمتع بأقوى شبكة وأسرع إنترنت في مصر والعالم.');
  const [customEnText, setCustomEnText] = useState('Together we can. Explore Vodafone Egypt network, plans and digital services.');
  const [fontSize, setFontSize] = useState<number>(24);
  const [copied, setCopied] = useState<string | null>(null);

  const copyFontName = (name: string) => {
    navigator.clipboard.writeText(name);
    setCopied(name);
    setTimeout(() => setCopied(null), 2000);
  };

  return (
    <div className="min-h-screen bg-[#0f0f11] text-white p-4 sm:p-6 lg:p-10 max-w-[1240px] mx-auto">
      {/* Top Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/10">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="px-4 py-2 rounded-full bg-white/10 hover:bg-[#d8f946] text-white hover:text-black transition-colors flex items-center gap-2 text-xs font-semibold cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
            <span>الرجوع للموقع</span>
          </button>
          <div className="w-2.5 h-2.5 rounded-full bg-red-600" />
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            استعراض خطوط فودافون مصر (Vodafone Fonts)
          </h1>
        </div>

        <div className="flex items-center gap-2 text-xs text-neutral-400">
          <span className="bg-red-500/10 text-red-400 border border-red-500/20 px-3 py-1 rounded-full font-mono">
            vodafone-regular-ar.woff
          </span>
          <span className="bg-blue-500/10 text-blue-400 border border-blue-500/20 px-3 py-1 rounded-full font-mono">
            vodafone-regular-en.woff
          </span>
        </div>
      </div>

      {/* Interactive Controls Bar */}
      <div className="mt-6 p-4 rounded-2xl bg-[#161619] border border-white/10 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 flex-1 min-w-[240px]">
          <Sliders className="w-4 h-4 text-[#d8f946]" />
          <span className="text-xs text-neutral-300 font-medium">حجم الخط: {fontSize}px</span>
          <input
            type="range"
            min="12"
            max="64"
            value={fontSize}
            onChange={(e) => setFontSize(Number(e.target.value))}
            className="w-48 accent-[#d8f946] cursor-pointer"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => copyFontName("font-family: 'vodafone-regular-ar';")}
            className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-xs text-neutral-300 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {copied === "font-family: 'vodafone-regular-ar';" ? <Check className="w-3.5 h-3.5 text-[#d8f946]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>نسخ كود العربي</span>
          </button>
          <button
            onClick={() => copyFontName("font-family: 'vodafone-regular-en';")}
            className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-xs text-neutral-300 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {copied === "font-family: 'vodafone-regular-en';" ? <Check className="w-3.5 h-3.5 text-[#d8f946]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>نسخ كود الإنجليزي</span>
          </button>
        </div>
      </div>

      {/* Main Grid: Arabic & English Side by Side / Stacked */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
        
        {/* ARABIC VODAFONE FONT PANEL */}
        <div className="p-6 rounded-3xl bg-[#161619] border border-red-500/20 shadow-xl space-y-6">
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <div>
              <span className="text-xs text-red-400 font-semibold uppercase tracking-wider block">
                الخط العربي الرسمي
              </span>
              <h2 className="text-lg font-bold text-white mt-0.5">
                Vodafone Regular Arabic
              </h2>
            </div>
            <span className="text-[11px] bg-red-500/15 text-red-400 px-2.5 py-1 rounded-md font-mono">
              vodafone-regular-ar
            </span>
          </div>

          {/* Live Editable Text Input */}
          <div>
            <label className="text-xs text-neutral-400 block mb-1.5">
              اكتب أي نص عربي لتجربته بالخط مباشرة:
            </label>
            <textarea
              rows={3}
              value={customArText}
              onChange={(e) => setCustomArText(e.target.value)}
              className="w-full p-3.5 rounded-xl bg-black/40 border border-white/10 text-white text-sm focus:outline-none focus:border-red-500 font-vodafone-ar leading-relaxed resize-none"
            />
          </div>

          {/* Dynamic Live Preview */}
          <div className="p-5 rounded-2xl bg-black/60 border border-white/5 space-y-4">
            <span className="text-[10px] text-neutral-500 uppercase tracking-wider block">معاينة مباشرة بالحجم المحدد ({fontSize}px):</span>
            <p 
              className="font-vodafone-ar text-white leading-relaxed"
              style={{ fontSize: `${fontSize}px` }}
            >
              {customArText}
            </p>
          </div>

          {/* Headline & Display Samples */}
          <div className="space-y-3 pt-2">
            <span className="text-xs text-neutral-400 font-semibold block">نماذج أحجام وعناوين رسمية:</span>
            
            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5">
              <span className="text-[10px] text-neutral-500 font-mono block mb-1">Display Title (36px):</span>
              <h3 className="font-vodafone-ar text-[32px] text-white leading-tight font-bold">
                أهلاً بيك في عالم فودافون مصر
              </h3>
            </div>

            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5">
              <span className="text-[10px] text-neutral-500 font-mono block mb-1">Subheading (22px):</span>
              <h4 className="font-vodafone-ar text-[22px] text-[#d8f946] leading-snug">
                عروض باقات فليكس وRED وباقات الإنترنت المنزلي
              </h4>
            </div>

            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5">
              <span className="text-[10px] text-neutral-500 font-mono block mb-1">Body Text (15px):</span>
              <p className="font-vodafone-ar text-[15px] text-neutral-300 leading-relaxed">
                مع تطبيق أنا فودافون، تقدر تتحكم في باقتك، تحول وتستقبل كاش عبر فودافون كاش في أي وقت وبكل سهولة.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5">
              <span className="text-[10px] text-neutral-500 font-mono block mb-1">Numbers & Currency (الأرقام والأسعار):</span>
              <p className="font-vodafone-ar text-xl text-white font-bold">
                ١٢٣٤٥٦٧٨٩٠ • 1234567890 • 45.00 ج.م
              </p>
            </div>

            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5">
              <span className="text-[10px] text-neutral-500 font-mono block mb-1">الحروف الأبجدية كاملة:</span>
              <p className="font-vodafone-ar text-base text-neutral-300 tracking-wide">
                أ ب ت ث ج ح خ د ذ ر ز س ش ص ض ط ظ ع غ ف ق ك ل م ن هـ و ي ة ء ؤ ئ
              </p>
            </div>
          </div>
        </div>

        {/* ENGLISH VODAFONE FONT PANEL */}
        <div dir="ltr" className="p-6 rounded-3xl bg-[#161619] border border-blue-500/20 shadow-xl space-y-6 text-left">
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <div>
              <span className="text-xs text-blue-400 font-semibold uppercase tracking-wider block">
                Official English Font
              </span>
              <h2 className="text-lg font-bold text-white mt-0.5">
                Vodafone Regular English
              </h2>
            </div>
            <span className="text-[11px] bg-blue-500/15 text-blue-400 px-2.5 py-1 rounded-md font-mono">
              vodafone-regular-en
            </span>
          </div>

          {/* Live Editable Text Input */}
          <div>
            <label className="text-xs text-neutral-400 block mb-1.5">
              Type any English text to test live:
            </label>
            <textarea
              rows={3}
              value={customEnText}
              onChange={(e) => setCustomEnText(e.target.value)}
              className="w-full p-3.5 rounded-xl bg-black/40 border border-white/10 text-white text-sm focus:outline-none focus:border-blue-500 font-vodafone-en leading-relaxed resize-none"
            />
          </div>

          {/* Dynamic Live Preview */}
          <div className="p-5 rounded-2xl bg-black/60 border border-white/5 space-y-4">
            <span className="text-[10px] text-neutral-500 uppercase tracking-wider block">Live Preview at selected size ({fontSize}px):</span>
            <p 
              className="font-vodafone-en text-white leading-relaxed"
              style={{ fontSize: `${fontSize}px` }}
            >
              {customEnText}
            </p>
          </div>

          {/* Headline & Display Samples */}
          <div className="space-y-3 pt-2">
            <span className="text-xs text-neutral-400 font-semibold block">Official Heading & Body Samples:</span>
            
            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5">
              <span className="text-[10px] text-neutral-500 font-mono block mb-1">Display Title (36px):</span>
              <h3 className="font-vodafone-en text-[32px] text-white leading-tight font-bold">
                Together We Can | Vodafone Egypt
              </h3>
            </div>

            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5">
              <span className="text-[10px] text-neutral-500 font-mono block mb-1">Subheading (22px):</span>
              <h4 className="font-vodafone-en text-[22px] text-[#38bdf8] leading-snug">
                Flex, RED & Home DSL High-Speed Plans
              </h4>
            </div>

            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5">
              <span className="text-[10px] text-neutral-500 font-mono block mb-1">Body Text (15px):</span>
              <p className="font-vodafone-en text-[15px] text-neutral-300 leading-relaxed">
                Download Ana Vodafone app to manage your account, pay bills, and transfer money securely with Vodafone Cash anytime.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5">
              <span className="text-[10px] text-neutral-500 font-mono block mb-1">Numbers & Symbols:</span>
              <p className="font-vodafone-en text-xl text-white font-bold">
                0123456789 • EGP 150.00 • +20 100 000 0000 • 5G / 4G+
              </p>
            </div>

            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5">
              <span className="text-[10px] text-neutral-500 font-mono block mb-1">Full English Alphabet:</span>
              <p className="font-vodafone-en text-base text-neutral-300 tracking-wide">
                ABCDEFGHIJKLMNOPQRSTUVWXYZ<br />
                abcdefghijklmnopqrstuvwxyz
              </p>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};
