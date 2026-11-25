import React from 'react';
import { Share2, CheckCircle2, ShieldCheck, Zap, Activity } from 'lucide-react';

export const AdTrackingCard: React.FC = () => {
  return (
    <div className="bg-white border border-[#DCE8DF] rounded-surface p-6 sm:p-7 shadow-xs font-['flat-jooza']">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-icon bg-[#EBF7EE] border border-[#BCE4C7] flex items-center justify-center text-[#00A844]">
            <Share2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-950 font-['flat-jooza']">
              منظومة تتبع الإعلانات وال CAPI المزدوجة
            </h3>
            <p className="text-xs text-slate-600">
              ربط هجين (Browser Pixel + Server-Side Conversion API) لتفادي حجب الإعلانات و iOS 14.5+
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-[#EBF7EE] border border-[#BCE4C7] px-3.5 py-1.5 rounded-full self-start sm:self-auto">
          <Activity className="w-3.5 h-3.5 text-[#00A844]" />
          <span className="text-[11px] font-bold text-[#007E33]">
            معدل المطابقة (EMQ): 9.4 / 10
          </span>
        </div>
      </div>

      {/* Grid of Ad Platforms */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
        {/* Meta / Facebook CAPI */}
        <div className="bg-[#FAFCFA] border border-[#EAF0EC] rounded-container p-4 hover:border-[#00A844] transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-900 font-['flat-jooza']">ميتا (Meta & IG)</span>
            <span className="text-[10px] bg-[#EBF7EE] text-[#007E33] font-bold px-2 py-0.5 rounded-full border border-[#BCE4C7]">
              نشط CAPI
            </span>
          </div>
          <div className="space-y-1 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Pixel ID:</span>
              <span className=" text-slate-800 font-bold">98234710293</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>حالة الربط:</span>
              <span className="text-[#007E33] font-bold flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 text-[#00A844]" />
                متصل سيرفر
              </span>
            </div>
          </div>
        </div>

        {/* TikTok Events API */}
        <div className="bg-[#FAFCFA] border border-[#EAF0EC] rounded-container p-4 hover:border-[#00A844] transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-900 font-['flat-jooza']">تيك توك (TikTok)</span>
            <span className="text-[10px] bg-[#EBF7EE] text-[#007E33] font-bold px-2 py-0.5 rounded-full border border-[#BCE4C7]">
              Events API
            </span>
          </div>
          <div className="space-y-1 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Pixel ID:</span>
              <span className=" text-slate-800 font-bold">CTK_883901</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>التكرار:</span>
              <span className="text-[#007E33] font-bold flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-[#00A844]" />
                Deduplication OK
              </span>
            </div>
          </div>
        </div>

        {/* Google Enhanced Conversions */}
        <div className="bg-[#FAFCFA] border border-[#EAF0EC] rounded-container p-4 hover:border-[#00A844] transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-900 font-['flat-jooza']">إعلانات جوجل</span>
            <span className="text-[10px] bg-[#EBF7EE] text-[#007E33] font-bold px-2 py-0.5 rounded-full border border-[#BCE4C7]">
              Enhanced V2
            </span>
          </div>
          <div className="space-y-1 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Conversion ID:</span>
              <span className=" text-slate-800 font-bold">AW-10928371</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>شفرة SHA-256:</span>
              <span className="text-[#007E33] font-bold">مفعلة</span>
            </div>
          </div>
        </div>

        {/* Snapchat Conversions API */}
        <div className="bg-[#FAFCFA] border border-[#EAF0EC] rounded-container p-4 hover:border-[#00A844] transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-900 font-['flat-jooza']">سناب شات</span>
            <span className="text-[10px] bg-[#EBF7EE] text-[#007E33] font-bold px-2 py-0.5 rounded-full border border-[#BCE4C7]">
              CAPI Live
            </span>
          </div>
          <div className="space-y-1 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Snap Pixel:</span>
              <span className=" text-slate-800 font-bold">SNP_0091823</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>الأحداث:</span>
              <span className="text-[#007E33] font-bold flex items-center gap-1">
                <Zap className="w-3 h-3 text-[#00A844]" />
                Purchase + AddToCart
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
