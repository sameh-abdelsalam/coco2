import { Check, Route, X, type LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';

/** One way to connect, with what it gives and what it costs. */
export type Way<T extends string> = { id: T; icon: LucideIcon; title: string; pros: string[]; cons: string[] };

/**
 * The first step where a feature has two ways to connect (owner 2026-12-06): the merchant picks one;
 * the other is hidden until this one is removed.
 */
export function ChooseWayCard<T extends string>({ title, description, ways, onPick }: { title: string; description: string; ways: Way<T>[]; onPick: (way: T) => void }) {
  return (
    <Card icon={Route} title={title} description={description}>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {ways.map((w) => (
          <div key={w.id} className="rounded-container border border-[#C8C8C8] bg-[#F4FBF7] p-4 space-y-3 flex flex-col">
            <span className="flex items-center gap-2 text-sm font-bold text-[#333333]">
              <w.icon className="w-4 h-4 text-[#0F9D58]" />
              {w.title}
            </span>
            <ul className="space-y-1.5 text-xs text-[#555555] flex-1">
              {w.pros.map((p) => (
                <li key={p} className="flex items-start gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#16A34A] shrink-0 mt-0.5" />
                  {p}
                </li>
              ))}
              {w.cons.map((p) => (
                <li key={p} className="flex items-start gap-1.5">
                  <X className="w-3.5 h-3.5 text-[#737373] shrink-0 mt-0.5" />
                  {p}
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => onPick(w.id)}
              className="motion-micro motion-press self-start px-5 py-2.5 rounded-control bg-[#0F9D58] text-white text-sm font-bold hover:bg-[#0B5E3B] cursor-pointer"
            >
              اختر هذه الطريقة
            </button>
          </div>
        ))}
      </div>
    </Card>
  );
}
