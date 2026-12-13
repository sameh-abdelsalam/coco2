// Site logo (owner, 2026-12-04): «كوكو أوردرز» in the font's الحروف المرسلة (ss01), «كوكو» in brand green,
// «أوردرز» dark (white on dark backgrounds); in English «CoCo Orders» the same way (owner, 2026-12-13).
import { useLang } from '../i18n';

export function Logo({ light = false }: { light?: boolean }) {
  const { lang } = useLang();
  const [first, second] = lang === 'ar' ? ['كوكو', 'أوردرز'] : ['CoCo', 'Orders'];
  return (
    <span className="whitespace-nowrap text-2xl font-medium leading-none [font-feature-settings:'ss01']">
      <span className="text-[#0F9D58]">{first}</span> <span className={light ? 'text-white' : 'text-[#333333]'}>{second}</span>
    </span>
  );
}
