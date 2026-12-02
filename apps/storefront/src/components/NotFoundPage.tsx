import React from 'react';
import { Home, AlertTriangle } from 'lucide-react';

interface NotFoundPageProps {
  onGoHome: () => void;
}

export const NotFoundPage: React.FC<NotFoundPageProps> = ({ onGoHome }) => {
  return (
    <div dir="rtl" className="w-full min-h-[70vh] flex flex-col items-center justify-center pt-32 pb-16 px-4 text-center">
      <div className="w-20 h-20 rounded-full bg-[#d8f946]/10 border border-[#d8f946]/30 flex items-center justify-center mb-6">
        <AlertTriangle className="w-10 h-10 text-[#d8f946]" />
      </div>

      <h1 className="text-4xl sm:text-6xl font-black text-white tracking-tight mb-3">
        404
      </h1>

      <h2 className="text-xl sm:text-2xl font-bold text-neutral-200 mb-4">
        عفواً! الصفحة أو المنتج غير موجود
      </h2>

      <p className="text-sm sm:text-base text-neutral-400 max-w-md mb-8 leading-relaxed">
        الرابط الذي تحاول الوصول إليه غير صحيح أو ربما تم تغيير مكانه أو حذفه
      </p>

      <button
        type="button"
        onClick={onGoHome}
        className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-[#d8f946] hover:bg-[#c2e438] text-black font-extrabold text-sm transition-all shadow-xl shadow-[#d8f946]/20 cursor-pointer transform hover:-translate-y-0.5"
      >
        <Home className="w-4 h-4" />
        <span>العودة للصفحة الرئيسية</span>
      </button>
    </div>
  );
};
