import React, { useMemo, useState } from 'react';
import { SettingsStep } from '@/components/common/SettingsSteps';
import { Copy, MapPin, Search, Wand2 } from 'lucide-react';
import { cn } from 'cn';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import { Switch } from '@/components/ui/switch';
import { GOVERNORATES } from '@/lib/order-catalog';
import type { GovernorateRate, ShippingPrices } from '@/lib/integrations-store';
import { PRICE_FIELDS, ShippingRatesTable } from './ShippingRatesTable';
import type { Section } from '@/lib/section-save';

export type Rates = Record<string, GovernorateRate>;

const emptyRate = (): GovernorateRate => ({ ships: true, areas: [] });

/** Fills in every governorate so the page always lists all 27. */
export const withAllGovernorates = (rates?: Rates): Rates => Object.fromEntries(GOVERNORATES.map((g) => [g.name, rates?.[g.name] ?? emptyRate()]));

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
        {withHints && <span className="text-[11px] font-bold text-[var(--c-text-2)]">{f.label}</span>}
        <MoneyInput
          value={value[f.key]}
          onChange={(v) => onChange({ ...value, [f.key]: v })}
          label={`${labelPrefix}: ${f.label}`}
          placeholder={inherit?.[f.key] !== undefined ? String(inherit[f.key]) : f.key === 'cost' && value.price !== undefined ? String(value.price) : '0'}
        />
        {withHints && <span className="text-[10px] text-[var(--c-muted)]">{f.hint}</span>}
      </label>
    ))}
  </div>
);

export const ShippingPricingSection: React.FC<{
  rates: Rates;
  onChange: (r: Rates) => void;
  /** Other installed shipping methods whose prices can be copied. */
  copySources: { id: string; name: string; rates?: Rates }[];
  /** Governorates another enabled method serves, and save errors keyed `rate:<governorate>`. */
  takenBy?: Record<string, string>;
  errors?: Record<string, string>;
  /** The save row of this container; it saves the prices only. */
  section: Section;
  /** What the server holds, for the closed head. */
  was: Rates;
}> = ({ rates, was, onChange, copySources, takenBy, errors, section }) => {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());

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

  const served = Object.values(was).filter((r) => r.ships && r.price != null).length;
  const bulkEmpty = PRICE_FIELDS.every(({ key }) => bulk[key] === undefined);

  return (
    <SettingsStep
      id="pricing"
      icon={MapPin}
      title="أسعار الشحن حسب المحافظة"
      description="كم يدفع العميل للشحن إلى كل محافظة؟ وكم يكلّف المتجر؟"
      value={served ? `تشحن إلى ${served} محافظة` : 'لا توجد أسعار بعد'}
      example="إذا كان سعر القاهرة 60 ج.م وتكلفتها 45 ج.م: يدفع العميل 60 ج.م، وتأخذ شركة الشحن 45 ج.م. ويمكن كتابة سعر مختلف لمنطقة معينة."
      affects="الشحن الظاهر للعميل في المتجر. المحافظة بدون سعر لا يستطيع العميل الطلب إليها."
      section={section}
    >
      {copySources.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold text-[var(--c-text-2)] ml-1">انسخ الأسعار من:</span>
          {copySources.map((src) => (
            <button
              key={src.id}
              type="button"
              onClick={() => onChange(withAllGovernorates(structuredClone(src.rates ?? {})))}
              className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control text-xs font-bold border border-[var(--c-line-strong)] bg-[var(--c-surface)] text-[var(--c-text)] hover:bg-[var(--c-brand-soft)] cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 text-[var(--c-brand)]" />
              {src.name}
            </button>
          ))}
        </div>
      )}

      {/* Bulk fill */}
      <div className="rounded-container border border-[var(--c-line)] bg-[var(--c-surface-2)] p-3 space-y-3">
        <div className="pb-1.5 border-b border-[var(--c-brand)]/30">
          <span className="block text-xs font-bold text-[var(--c-text)]">سعر واحد لمحافظات كثيرة</span>
          <span className="block text-[11px] text-[var(--c-muted)] mt-0.5">
            إذا كانت أسعارك واحدة في أغلب المحافظات، فاكتبها هنا مرة واحدة واضغط «طبّق»، ثم عدّل المحافظات المختلفة فقط من الجدول بالأسفل.
          </span>
        </div>
        <span className="block text-xs font-bold text-[var(--c-text-2)]">1. اكتب الأسعار</span>
        <PriceInputs value={bulk} onChange={setBulk} labelPrefix="الملء الجماعي" withHints />
        <span className="block text-xs font-bold text-[var(--c-text-2)]">2. اختر المحافظات التي تأخذ هذه الأسعار</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all' as const, label: 'كل المحافظات' },
            { id: 'selected' as const, label: `المحافظات التي حددتها في الجدول (${selected.size})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTarget(t.id)}
              aria-pressed={target === t.id}
              className={cn(
                'motion-micro px-3 py-1.5 rounded-control text-xs font-bold border cursor-pointer',
                target === t.id
                  ? 'bg-[var(--c-brand)] text-[var(--c-on-brand)] border-transparent'
                  : 'bg-[var(--c-surface)] text-[var(--c-text)] border-[var(--c-line)] hover:bg-[var(--c-brand-soft)]',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <span className="block text-xs font-bold text-[var(--c-text-2)]">3. اختيارات إضافية</span>
        <div className="flex flex-col gap-2.5 rounded-container border border-[var(--c-line)] bg-[var(--c-surface)] p-3">
          <Switch
            checked={onlyEmpty}
            onChange={setOnlyEmpty}
            label="لا تغيّر الأسعار المكتوبة"
            description="تُكتب الأسعار في المحافظات التي ليس لها سعر بعد، وتبقى المحافظات التي لها سعر كما هي."
          />
          <Switch
            checked={resetAreas}
            onChange={setResetAreas}
            label="احذف أسعار المناطق الخاصة"
            description="إذا كتبت من قبل سعرًا مختلفًا لمنطقة داخل محافظة، يُحذف وتأخذ المنطقة سعر محافظتها."
          />
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={applyBulk}
            disabled={(bulkEmpty && !resetAreas) || (target === 'selected' && selected.size === 0)}
            className="motion-micro motion-press inline-flex items-center gap-1.5 px-4 py-2 rounded-control text-xs font-bold bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Wand2 className="w-3.5 h-3.5" />
            طبّق
          </button>
          {appliedNote && <span className="motion-enter text-xs font-bold text-[var(--c-brand)]">{appliedNote}</span>}
        </div>
      </div>

      {/* Governorates: a table with a prices accordion and an areas accordion per row */}
      <div className="space-y-2">
        <div className="relative max-w-md">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--c-muted)]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث في المحافظات والمناطق"
            aria-label="ابحث في المحافظات والمناطق"
            className="motion-micro h-10 w-full pr-9 pl-3 rounded-container border border-[var(--c-line)] bg-[var(--c-surface)] text-sm text-[var(--c-text)] placeholder:text-[var(--c-muted)] focus:outline-none focus:border-[var(--c-brand)]"
          />
        </div>
        <ShippingRatesTable
          names={visible}
          rates={rates}
          selected={selected}
          onToggle={(name) =>
            setSelected((prev) => {
              const next = new Set(prev);
              if (next.has(name)) next.delete(name);
              else next.add(name);
              return next;
            })
          }
          onToggleAll={() =>
            // Only the rows shown by the search; what was chosen before it stays chosen.
            setSelected((prev) => (visible.every((n) => prev.has(n)) ? new Set([...prev].filter((n) => !visible.includes(n))) : new Set([...prev, ...visible])))
          }
          onUpdate={updateGov}
          takenBy={takenBy}
          errors={errors}
        />
      </div>
    </SettingsStep>
  );
};
