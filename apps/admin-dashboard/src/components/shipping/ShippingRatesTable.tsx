import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import { DataTable, SelectionCheckbox, selectedRowClass, useRowAccordion, AccordionRow, TABLE_CARD } from '@/components/data-table';
import { AccordionCell, DETAILS_ROW, rowClass } from '@/components/common/ModulePage';
import { FieldError, addRowBtnCls } from '@/components/common/form';
import { formatMoney } from '@/lib/money';
import type { GovernorateRate, ShippingPrices } from '@/lib/integrations-store';

/** The four prices of a governorate or an area, in table order. */
export const PRICE_FIELDS: { key: keyof ShippingPrices; label: string; hint: string }[] = [
  { key: 'price', label: 'سعر الشحن', hint: 'ما يدفعه العميل مقابل الشحن' },
  { key: 'cost', label: 'تكلفتك على الشركة', hint: 'ما تدفعه أنت للشركة، اتركها فارغة إذا كانت مثل سعر الشحن' },
  { key: 'returnPrice', label: 'سعر الرجوع', hint: 'سعر رجوع الشحنة عند رفض الاستلام أو المرتجع' },
  { key: 'exchangePrice', label: 'سعر الاستبدال', hint: 'سعر مشوار الاستبدال، ذهابًا وإيابًا' },
];

type Panel = 'prices' | 'areas';

/** Arabic count of areas: one, two, a few (3-10), or many. */
const areasLabel = (n: number) => (n === 0 ? 'بدون مناطق' : n === 1 ? 'منطقة واحدة' : n === 2 ? 'منطقتان' : n <= 10 ? `${n} مناطق` : `${n} منطقة`);

const priceText = (n?: number) => (n === undefined ? '-' : formatMoney(n));

/** Divider styles shared with the other accordions: header line, then light lines between rows. */
const HEAD_LINE = 'border-b border-[var(--c-brand)]/30';
const ROW_LINE = 'border-b border-[var(--c-brand)]/15 last:border-b-0';

/**
 * Governorates as a data table: each row has the "we ship there" switch, its prices and areas
 * count. The prices accordion edits the governorate prices; the areas accordion lists its areas
 * with a labelled column for every price. An area's empty price follows its governorate.
 */
export function ShippingRatesTable({
  names,
  rates,
  selected,
  onToggle,
  onToggleAll,
  onUpdate,
  takenBy = {},
  errors = {},
}: {
  names: string[];
  rates: Record<string, GovernorateRate>;
  selected: Set<string>;
  onToggle: (name: string) => void;
  onToggleAll: () => void;
  onUpdate: (name: string, patch: Partial<GovernorateRate>) => void;
  /** Governorates another enabled method already serves, with its name (one method per governorate). */
  takenBy?: Record<string, string>;
  /** Save errors keyed `rate:<governorate>`. */
  errors?: Record<string, string>;
}) {
  const { isOpen, toggle } = useRowAccordion<Panel>();
  const allState = names.length > 0 && names.every((n) => selected.has(n)) ? true : names.some((n) => selected.has(n)) ? 'indeterminate' : false;

  return (
    <div className={TABLE_CARD}>
      <DataTable chosen={selected.size} className="even-cols w-full text-center table-auto border-collapse">
        <thead>
          <tr className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line-strong)] text-[var(--c-text)] text-xs font-bold">
            <th className="py-3 px-1">
              <SelectionCheckbox state={allState} onChange={onToggleAll} label="تحديد كل المحافظات الظاهرة" />
            </th>
            {['المحافظة', 'الشحن إليها', ...PRICE_FIELDS.map((f) => f.label), 'المناطق'].map((h) => (
              <th key={h} className="py-3 px-1.5 font-bold leading-tight">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--c-line)] text-xs">
          {names.length === 0 && (
            <tr>
              <td colSpan={8} className="py-10 text-[var(--c-text-2)]">
                لا توجد محافظة أو منطقة بهذا الاسم.
              </td>
            </tr>
          )}
          {names.map((name) => {
            const r = rates[name];
            return (
              <React.Fragment key={name}>
                <tr className={rowClass(selected.has(name), isOpen(name), selectedRowClass)}>
                  <td className="py-3 px-1 align-middle">
                    <SelectionCheckbox state={selected.has(name)} onChange={() => onToggle(name)} label={`تحديد ${name}`} />
                  </td>
                  <td className="py-3 px-1.5 align-middle font-bold text-[var(--c-text)]">
                    {name}
                    {takenBy[name] && !errors['rate:' + name] && <span className="block text-[10px] text-amber-700">تشحنها {takenBy[name]}</span>}
                    <FieldError message={errors['rate:' + name]} />
                  </td>
                  <td className="py-3 px-1.5 align-middle">
                    <Switch hideLabel checked={r.ships} onChange={(v) => onUpdate(name, { ships: v })} label={`الشحن إلى ${name}`} />
                  </td>
                  {PRICE_FIELDS.map((f, k) => (
                    <td key={f.key} className="py-3 px-1 align-middle whitespace-nowrap">
                      {k === 0 ? (
                        <AccordionCell open={isOpen(name, 'prices')} onClick={() => toggle(name, 'prices')} title={`تعديل أسعار ${name}`}>
                          <span className={cn('font-bold', r.price === undefined ? 'text-[var(--c-muted)]' : 'text-[var(--c-text)]')}>{priceText(r.price)}</span>
                        </AccordionCell>
                      ) : (
                        <span className="text-[var(--c-text)]">{priceText(r[f.key])}</span>
                      )}
                    </td>
                  ))}
                  <td className="py-3 px-1 align-middle whitespace-nowrap">
                    <AccordionCell open={isOpen(name, 'areas')} onClick={() => toggle(name, 'areas')} title={`مناطق ${name}`}>
                      <span className="font-bold text-[var(--c-text)]">{areasLabel(r.areas.length)}</span>
                    </AccordionCell>
                  </td>
                </tr>

                <AccordionRow open={isOpen(name)} colSpan={8} className={DETAILS_ROW} cellClassName="px-3 py-3">
                  <div className="w-0 min-w-full">
                    {isOpen(name, 'prices') ? (
                      <GovernoratePrices name={name} rate={r} onUpdate={(p) => onUpdate(name, p)} />
                    ) : (
                      <AreasEditor name={name} rate={r} onUpdate={(p) => onUpdate(name, p)} />
                    )}
                  </div>
                </AccordionRow>
              </React.Fragment>
            );
          })}
        </tbody>
      </DataTable>
    </div>
  );
}

/** Prices accordion: the four prices with their labels. */
function GovernoratePrices({ name, rate, onUpdate }: { name: string; rate: GovernorateRate; onUpdate: (p: Partial<GovernorateRate>) => void }) {
  return (
    <div className="motion-enter space-y-3 text-right">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {PRICE_FIELDS.map((f) => (
          <label key={f.key} className="flex flex-col gap-1">
            <span className={cn('text-[11px] font-bold text-[var(--c-text-2)] pb-1', HEAD_LINE)}>{f.label}</span>
            <MoneyInput
              value={rate[f.key]}
              onChange={(v) => onUpdate({ [f.key]: v })}
              label={`${name}: ${f.label}`}
              placeholder={f.key === 'cost' && rate.price !== undefined ? String(rate.price) : '0'}
            />
            <span className="text-[10px] text-[var(--c-muted)]">{f.hint}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

/** Areas accordion: a header row naming every column, one row per area, and "add an area". */
function AreasEditor({ name, rate, onUpdate }: { name: string; rate: GovernorateRate; onUpdate: (p: Partial<GovernorateRate>) => void }) {
  const setArea = (i: number, patch: Partial<GovernorateRate['areas'][number]>) => onUpdate({ areas: rate.areas.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  // On a phone each area is a block: its name, the four prices two on a line, and its delete button.
  const cols = 'grid grid-cols-2 md:grid-cols-[minmax(8rem,1.4fr)_repeat(4,minmax(6rem,1fr))_2.5rem] gap-2 items-center';
  return (
    <div className="motion-enter space-y-2 text-right">
      <p className="text-[11px] text-[var(--c-muted)]">المنطقة تتبع أسعار {name}، إلا إذا كتبت لها سعرًا خاصًا. الرقم الباهت في الخانة هو سعر المحافظة.</p>
      {rate.areas.length > 0 && (
        <div>
          <div className={cn(cols, HEAD_LINE, 'max-md:hidden pb-1.5 text-[11px] font-bold text-[var(--c-text-2)] text-center')}>
            <span>اسم المنطقة</span>
            {PRICE_FIELDS.map((f) => (
              <span key={f.key}>{f.label}</span>
            ))}
            <span className="sr-only">حذف</span>
          </div>
          {rate.areas.map((a, i) => (
            <div key={i} className={cn(cols, ROW_LINE, 'py-2')}>
              <input
                value={a.name}
                onChange={(e) => setArea(i, { name: e.target.value })}
                placeholder="مثل: مدينة نصر"
                aria-label={`اسم المنطقة ${i + 1} في ${name}`}
                className="motion-micro max-md:col-span-2 h-10 w-full px-3 rounded-control border border-[var(--c-line)] bg-[var(--c-surface)] text-sm focus:outline-none focus:border-[var(--c-brand)]"
              />
              {PRICE_FIELDS.map((f) => (
                <div key={f.key} className="min-w-0 space-y-1">
                  <span className="md:hidden block text-[11px] text-[var(--c-text-2)]">{f.label}</span>
                  <MoneyInput
                    value={a[f.key]}
                    onChange={(v) => setArea(i, { [f.key]: v })}
                    label={`${a.name || `المنطقة ${i + 1}`}: ${f.label}`}
                    placeholder={rate[f.key] !== undefined ? String(rate[f.key]) : '0'}
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={() => onUpdate({ areas: rate.areas.filter((_, j) => j !== i) })}
                aria-label={`حذف المنطقة ${a.name || i + 1}`}
                className="motion-micro w-10 max-md:col-span-2 max-md:w-full h-10 rounded-icon border border-rose-300 bg-[var(--c-surface)] text-rose-700 text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span className="md:hidden">حذف المنطقة</span>
              </button>
            </div>
          ))}
        </div>
      )}
      <button type="button" onClick={() => onUpdate({ areas: [...rate.areas, { name: '' }] })} className={addRowBtnCls}>
        <Plus className="w-3.5 h-3.5" />
        أضف منطقة
      </button>
    </div>
  );
}
