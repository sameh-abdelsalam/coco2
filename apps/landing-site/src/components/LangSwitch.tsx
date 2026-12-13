// The floating button (bottom left, owner 2026-12-13) that switches the site between Arabic and English; it names the other language.
import { Languages } from 'lucide-react';
import { useLang } from '../i18n';

export function LangSwitch() {
  const { lang, setLang } = useLang();
  const next = lang === 'ar' ? 'en' : 'ar';
  return (
    <button
      type="button"
      onClick={() => setLang(next)}
      lang={next}
      aria-label={next === 'en' ? 'Switch to English' : 'التبديل إلى العربية'}
      className="fixed left-4 bottom-4 z-50 inline-flex items-center gap-2 px-4 py-2.5 text-sm text-white bg-[#07110c]/80 border border-brand/50 backdrop-blur-xl shadow-[0_10px_30px_-10px_rgb(15_157_88/0.7)] hover:border-brand transition-colors"
    >
      <Languages className="w-4 h-4 text-[#4ADE80]" />
      {next === 'en' ? 'English' : 'العربية'}
    </button>
  );
}
