import React, { useMemo, useState } from 'react';
import { ChevronDown, Copy, Plus, Search, Trash2, Wand2 } from 'lucide-react';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import { GOVERNORATES } from '@/lib/order-catalog';
import type { GovernorateRate, ShippingPrices } from '@/lib/integrations-store';

export type Rates = Record<string, GovernorateRate>;

const PRICE_FIELDS: { key: keyof ShippingPrices; label: string; hint: string }[] = [
  { key: 'price', label: 'سعر الشحن', hint: 'ما يدفعه العميل' },
  { key: 'cost', label: 'تكلفتك على الشركة', hint: 'فارغة = نفس السعر' },
  { key: 'returnPrice', label: 'سعر الرجوع', hint: 'رفض الاستلام والمرتجع' },
  { key: 'exchangePrice', label: 'سعر الاستبدال', hint: 'ذهابًا وإيابًا' },
];

const emptyRate = (): GovernorateRate => ({ ships: true, areas: [] });

/** Fills in every governorate so the page always lists all 27. */
export const withAllGovernorates = (rates?: Rates): Rates =>
  Object.fromEntries(GOVERNORATES.map((g) => [g.name, rates?.[g.name] ?? emptyRate()]));

const money = (n?: number) => (n === undefined ? '' : `${n.toLocaleString('en-US')} ج.م`);

/** The four price inputs; placeholders show the inherited value. */
const PriceInputs: React.FC<{ value: ShippingPrices; onChange: (v: ShippingPrices) => void; inherit?: ShippingPrices; labelPrefix: string; withHints?: boolean }> = ({
  value,
  onChange,
  inherit,
  labelPrefix,
  withHints,
}) => (
  <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
    {PRICE_FIELDS.map((f) => (
      <label key={f.key} className="flex flex-col gap-1">
        {withHints && <span className="text-[11px] font-bold text-[#526174]">{f.label}</span>}
        <MoneyInput
          value={value[f.key]}
          onChange={(v) => onChange({ ...value, [f.key]: v })}
          label={`${labelPrefix}: ${f.label}`}
          placeholder={inherit?.[f.key] !== undefined ? String(inherit[f.key]) : f.key === 'cost' && value.price !== undefined ? String(value.price) : '0'}
        />
        {withHints && <span className="text-[10px] text-[#68778A]">{f.hint}</span>}
      </label>
    ))}
  </div>
);

export const ShippingPricingSection: React.FC<{
  rates: Rates;
  onChange: (r: Rates) => void;
  /** Other installed shipping methods whose prices can be copied. */
  copySources: { id: string; name: string; rates?: Rates }[];
}> = ({ rates, onChange, copySources }) => {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [openGov, setOpenGov] = useState<string | null>(null);

  // Bulk fill
  const [bulk, setBulk] = useState<ShippingPrices>({});
  const [target, setTarget] = useState<'all' | 'selected'>('all');
  const [onlyEmpty, setOnlyEmpty] = useState(false);
  const [resetAreas, setResetAreas] = useState(false);
  const [appliedNote, setAppliedNote] = useState('');

  const names = GOVERNORATES.map((g) => g.name);
  const q = query.trim();
  const visible = useMemo(
    () => names.filter((n) => !q || n.includes(q) || rates[n]?.areas.some((a) => a.name.includes(q))),
    [q, rates], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const updateGov = (name: string, patch: Partial<GovernorateRate>) => onChange({ ...rates, [name]: { ...rates[name], ...patch } });

  const applyBulk = () => {
    const targets = target === 'all' ? names : names.filter((n) => selected.has(n));
    const next = { ...rates };
    targets.forEach((n) => {
      const r = { ...next[n] };
      PRICE_FIELDS.forEach(({ key }) => {
        if (bulk[key] === undefined) return;
        if (onlyEmpty && r[key] !== undefined) return;
        r[key] = bulk[key];
      });
      if (resetAreas) r.areas = r.areas.map((a) => ({ name: a.name }));
      next[n] = r;
    });
    onChange(next);
    setAppliedNote(`تم التطبيق على ${targets.length} محافظة.`);
    setTimeout(() => setAppliedNote(''), 2500);
  };

  const allSelected = selected.size === names.length;
  const bulkEmpty = PRICE_FIELDS.every(({ key }) => bulk[key] === undefined);

  return (
    <section className="motion-enter bg-white rounded-surface border border-[#C5CED9] shadow-xs p-4 sm:p-5 space-y-4">
      <header>
        <h2 className="text-sm sm:text-base font-bold text-[#17212F]">أسعار الشحن حسب المحافظة</h2>
        <p className="text-xs text-[#526174] mt-0.5">حدد سعر الشحن وتكلفته وسعر الرجوع والاستبدال لكل محافظة، ويمكنك تخصيص سعر لمناطق معينة.</p>
      </header>

      {copySources.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold text-[#526174] ml-1">انسخ الأسعار من:</span>
          {copySources.map((src) => (
            <button
              key={src.id}
              type="button"
              onClick={() => onChange(withAllGovernorates(structuredClone(src.rates ?? {})))}
              className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control text-xs font-bold border border-[#C5CED9] bg-white text-[#17212F] hover:bg-[#F1F4F7] cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 text-[#00A844]" />
              {src.name}
            </button>
          ))}
        </div>
      )}

      {/* Bulk fill */}
      <div className="rounded-container border border-[#E1E7EE] bg-[#F7F9FB] p-3 space-y-3">
        <div className="pb-1.5 border-b border-[#00A844]/30">
          <span className="block text-xs font-bold text-[#17212F]">املأ الكل مرة واحدة</span>
          <span className="block text-[11px] text-[#68778A] mt-0.5">إذا كانت الأسعار واحدة في كل المحافظات فاكتبها هنا مرة واحدة، ثم عدّل المختلف فقط.</span>
        </div>
        <PriceInputs value={bulk} onChange={setBulk} labelPrefix="الملء الجماعي" withHints />
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all' as const, label: 'كل المحافظات' },
            { id: 'selected' as const, label: `المحافظات المحددة (${selected.size})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTarget(t.id)}
              aria-pressed={target === t.id}
              className={cn(
                'motion-micro px-3 py-1.5 rounded-control text-xs font-bold border cursor-pointer',
                target === t.id ? 'bg-[#00A844] text-white border-transparent' : 'bg-white text-[#17212F] border-[#C5CED9] hover:bg-[#F1F4F7]',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-1.5 text-xs text-[#17212F]">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={onlyEmpty} onChange={(e) => setOnlyEmpty(e.target.checked)} className="w-4 h-4 accent-[#00A844]" />
            الخانات الفارغة فقط (لا تغيّر ما فيه رقم)
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={resetAreas} onChange={(e) => setResetAreas(e.target.checked)} className="w-4 h-4 accent-[#00A844]" />
            المناطق تتبع سعر محافظتها (يُحذف أي سعر خاص بمنطقة)
          </label>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={applyBulk}
            disabled={(bulkEmpty && !resetAreas) || (target === 'selected' && selected.size === 0)}
            className="motion-micro motion-press inline-flex items-center gap-1.5 px-4 py-2 rounded-control text-xs font-bold bg-[#00A844] text-white hover:bg-[#008F3A] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Wand2 className="w-3.5 h-3.5" />
            طبّق
          </button>
          {appliedNote && <span className="motion-enter text-xs font-bold text-[#007E33]">{appliedNote}</span>}
        </div>
      </div>

      {/* Governorates */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[14rem] max-w-md">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#68778A]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث في المحافظات والمناطق"
              className="motion-micro h-10 w-full pr-9 pl-3 rounded-container border border-[#C5CED9] bg-white text-sm text-[#17212F] placeholder:text-[#68778A] focus:outline-none focus:border-[#00A844]"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-bold text-[#17212F] cursor-pointer">
            <input
              type="checkbox"
              checked={allSelected}
              ref={(el) => {
                if (el) el.indeterminate = selected.size > 0 && !allSelected;
              }}
              onChange={() => setSelected(allSelected ? new Set() : new Set(names))}
              className="w-4 h-4 accent-[#00A844]"
            />
            تحديد الكل ({names.length} محافظة)
          </label>
        </div>

        <div className="rounded-container border border-[#C5CED9] divide-y divide-[#E1E7EE] overflow-hidden">
          {visible.length === 0 && <p className="p-4 text-center text-xs text-[#68778A]">لا توجد محافظة أو منطقة بهذا الاسم.</p>}
          {visible.map((name) => {
            const r = rates[name];
            const open = openGov === name || (!!q && r.areas.some((a) => a.name.includes(q)));
            return (
              <div key={name} className={cn(open && 'bg-[#F3FAF6]')}>
                <div className="flex items-center gap-3 px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={selected.has(name)}
                    onChange={() =>
                      setSelected((prev) => {
                        const next = new Set(prev);
                        if (next.has(name)) next.delete(name);
                        else next.add(name);
                        return next;
                      })
                    }
                    aria-label={`تحديد ${name}`}
                    className="w-4 h-4 accent-[#00A844] cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => setOpenGov(openGov === name ? null : name)}
                    aria-expanded={open}
                    className="flex-1 flex items-center justify-between gap-3 text-right cursor-pointer"
                  >
                    <span className="text-sm font-bold text-[#17212F]">{name}</span>
                    <span className="flex items-center gap-2 text-xs">
                      {!r.ships ? (
                        <span className="font-bold text-rose-600">لا نشحن إليها</span>
                      ) : r.price === undefined ? (
                        <span className="text-[#68778A]">بدون سعر شحن</span>
                      ) : (
                        <span className="font-bold text-[#007E33]">{money(r.price)}</span>
                      )}
                      {r.areas.length > 0 && <span className="text-[#526174]">({r.areas.length} منطقة)</span>}
                      <ChevronDown className={cn('w-4 h-4 text-[#526174] transition-transform duration-200', open && 'rotate-180 text-[#00A844]')} />
                    </span>
                  </button>
                </div>

                {open && (
                  <div className="motion-enter px-3 pb-3 space-y-3">
                    <Switch
                      checked={r.ships}
                      onChange={(v) => updateGov(name, { ships: v })}
                      label="نشحن إلى هذه المحافظة"
                      description="إذا أوقفتها فلن تظهر للعميل في المتجر، ولكل طرق الشحن."
                      className="p-3 rounded-container bg-white border border-[#E1E7EE]"
                    />
                    <PriceInputs value={r} onChange={(v) => updateGov(name, v)} labelPrefix={name} withHints />

                    <div className="space-y-2">
                      <div className="pb-1.5 border-b border-[#00A844]/30">
                        <span className="block text-xs font-bold text-[#17212F]">المناطق ({r.areas.length})</span>
                        <span className="block text-[11px] text-[#68778A] mt-0.5">تتبع المنطقة أسعار محافظتها، إلا إذا كتبت لها سعرًا خاصًا.</span>
                      </div>
                      {r.areas.map((a, i) => (
                        <div key={i} className="motion-enter grid grid-cols-[1fr_2.5rem] lg:grid-cols-[12rem_1fr_2.5rem] gap-2 items-start">
                          <input
                            value={a.name}
                            onChange={(e) => updateGov(name, { areas: r.areas.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })}
                            placeholder="اسم المنطقة"
                            aria-label={`اسم المنطقة ${i + 1} في ${name}`}
                            className="motion-micro h-10 w-full px-3 rounded-control border border-[#C5CED9] bg-white text-sm focus:outline-none focus:border-[#00A844]"
                          />
                          <div className="col-span-2 lg:col-span-1 row-start-2 lg:row-start-auto">
                            <PriceInputs
                              value={a}
                              onChange={(v) => updateGov(name, { areas: r.areas.map((x, j) => (j === i ? { ...x, ...v } : x)) })}
                              inherit={r}
                              labelPrefix={a.name || `المنطقة ${i + 1}`}
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => updateGov(name, { areas: r.areas.filter((_, j) => j !== i) })}
                            aria-label={`حذف المنطقة ${i + 1}`}
                            className="motion-micro w-10 h-10 rounded-icon border border-rose-200 bg-white text-rose-600 flex items-center justify-center cursor-pointer hover:bg-rose-50 col-start-2 row-start-1 lg:col-start-3"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => updateGov(name, { areas: [...r.areas, { name: '' }] })}
                        className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs font-bold border border-dashed border-[#00A844] text-[#007E33] bg-[#E5F5EB]/50 hover:bg-[#E5F5EB] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        أضف منطقة
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
