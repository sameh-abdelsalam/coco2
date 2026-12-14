// Arabic and English for the intro site (owner, 2026-12-13): the visitor's choice is kept in localStorage,
// the page direction follows it, and every text is written as { ar, en }.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type Lang = 'ar' | 'en';
export type T = { ar: string; en: string };

const KEY = 'coco-lang';
const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: 'ar', setLang: () => {} });

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => {
    try {
      return localStorage.getItem(KEY) === 'en' ? 'en' : 'ar';
    } catch {
      return 'ar'; // blocked storage never stops the page
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(KEY, lang);
    } catch {
      // The choice still applies to this visit.
    }
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);
  return <Ctx.Provider value={{ lang, setLang }}>{children}</Ctx.Provider>;
}

/** The current language, a setter, and t() that picks a text's side. */
export function useLang() {
  const { lang, setLang } = useContext(Ctx);
  const t = (x: T) => x[lang];
  return { lang, setLang, t };
}
