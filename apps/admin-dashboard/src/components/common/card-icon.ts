import {
  BarChart3,
  BellRing,
  BookOpen,
  Boxes,
  CalendarClock,
  ClipboardCheck,
  Globe,
  History,
  KeyRound,
  Link2,
  Mail,
  Megaphone,
  MessageCircle,
  MessagesSquare,
  Package,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  Target,
  Truck,
  UserRound,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

/**
 * The icon in a card's header (owner, 2026-12-04: every card head has an icon), chosen from the
 * card's title so every card gets one without each page picking it. The first rule whose words
 * appear in the title wins; a card can still pass its own icon.
 */
const RULES: [RegExp, LucideIcon][] = [
  [/واتساب|رسائل التأكيد/, MessageCircle],
  [/سجل/, History],
  [/رسائل|رسالة/, MessagesSquare],
  [/Koko Pay|أجهزة|هاتف/, Smartphone],
  [/مصادقة|موافقة|كلمة المرور|المفتاح/, ShieldCheck],
  [/البريد/, Mail],
  [/البيانات الشخصية|الحساب/, UserRound],
  [/الفريق|العملاء|جماهير/, Users],
  [/الشحن/, Truck],
  [/الدفع|تحويل|المبالغ|التحصيل/, Wallet],
  [/المرتجعات|استبدال/, RotateCcw],
  [/المخزون/, Boxes],
  [/المنتجات|كتالوج/, Package],
  [/الإعلان|الحملات|حملات/, Megaphone],
  [/روابط|ربط/, Link2],
  [/أداء|التقرير|إشارات|صحة/, BarChart3],
  [/تنبيه/, BellRing],
  [/قواعد|التأكيد/, ClipboardCheck],
  [/من أين|مصدر/, Target],
  [/الشراء|متى/, CalendarClock],
  [/كيف يعمل|حدود/, BookOpen],
  [/المتجر|النطاق/, Store],
  [/الذكاء|AI/, Sparkles],
  [/الموقع|نطاق/, Globe],
  [/المفتاح العام/, KeyRound],
];

export function cardIcon(title: string): LucideIcon {
  return RULES.find(([re]) => re.test(title))?.[1] ?? Settings2;
}
