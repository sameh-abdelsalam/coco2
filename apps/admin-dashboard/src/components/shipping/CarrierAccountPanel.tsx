import { DetailsTable, NotAvailable } from '@/components/data-table';
import { useLastSeen } from '@/lib/last-seen';
import { useEffect, useState } from 'react';
import { AlertTriangle, Pencil, Plus, Wallet } from 'lucide-react';
import { cn } from 'cn';
import { useCollection } from '@/lib/collection';
import { integrationsStore, type ShippingBilling } from '@/lib/integrations-store';
import { carrierAccountStore, loadCarrierAccount } from '@/lib/api/carrier-account-api';
import { ENTRY_LABELS, depositShortfall, isLowBalance, payMethodLabel, usesBalance, usesOwed, type AccountAction } from '@/lib/carrier-billing';
import { formatMoney } from '@/lib/money';
import { notify } from '@/lib/notify';
import { CarrierAccountDialog } from '@/components/shipping/CarrierAccountDialog';
import { cairoFormat } from '@/lib/order-dates';
import { DateLines } from '@/components/common/DateLines';

const dateFmt = cairoFormat({ timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', hour: 'numeric', minute: '2-digit' });

/**
 * The store's account with a shipping company, from the saved company (not the page's draft): the
 * balance or the amount owed, the actions that fit the mode, and the latest movements. A chosen
 * mode is saved by the «حفظ المحاسبة» button of its container (owner, 2026-12-04: nothing saves by
 * itself); until the chosen mode is saved the panel waits, so an action never hits the wrong account.
 */
export function CarrierAccountPanel({ appId, draft }: { appId: string; draft: ShippingBilling }) {
  const [apps] = useCollection(integrationsStore);
  const [entries] = useCollection(carrierAccountStore);
  const [action, setAction] = useState<AccountAction['kind'] | null>(null);
  const saved = apps.find((a) => a.id === appId)?.settings.billing;

  // A failed load must not read as "no movements yet". The entries land in carrierAccountStore.
  const seen = useLastSeen(`carrier-account:${appId}`, () => loadCarrierAccount(appId).then((error) => (error ? Promise.reject(new Error(error)) : true)), {
    areas: ['integrations', 'orders', 'collections'],
  });
  const loadFailed = !!seen.error;
  useEffect(() => {
    if (seen.error) notify.error('تعذّر تحميل حركات حساب الشركة', { description: seen.error });
  }, [seen.error]);

  const draftHasAccount = usesBalance(draft) || usesOwed(draft) || draft.mode === 'per_shipment';
  if (!draftHasAccount) return null;
  const changed = !saved || saved.mode !== draft.mode || (draft.mode === 'per_shipment' && saved.payTiming !== draft.payTiming);
  if (changed)
    return (
      <p className="rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)] p-3 text-xs text-[var(--c-text-2)] max-w-2xl">
        أكمل طريقة الدفع أعلاه، فتُحفظ وحدها ويظهر هنا حساب الشركة وحركاته.
      </p>
    );

  const balance = usesBalance(saved);
  const owed = usesOwed(saved);
  const list = entries.filter((e) => e.appId === appId).slice(0, 10);
  const low = isLowBalance(saved);
  const shortfall = depositShortfall(saved);
  const value = balance ? (saved.balance ?? 0) : (saved.owed ?? 0);

  return (
    <div className="rounded-container border border-[var(--c-line)] bg-[var(--c-surface-2)] p-3 sm:p-4 space-y-3">
      {(balance || owed) && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-9 h-9 rounded-icon bg-[var(--c-surface)] text-[var(--c-brand)] flex items-center justify-center shrink-0 border border-[var(--c-line)]">
            <Wallet className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-[10rem]">
            <span className="block text-xs text-[var(--c-text-2)]">{balance ? 'الرصيد الحالي لدى الشركة' : 'المبلغ المستحق للشركة'}</span>
            <span className={cn('block text-lg', balance && value < 0 ? 'text-rose-700' : balance ? 'text-[var(--c-brand)]' : 'text-amber-700')}>{formatMoney(value)}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {balance && (
              <button
                type="button"
                onClick={() => setAction('topup')}
                className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                إضافة رصيد
              </button>
            )}
            {owed && (
              <button
                type="button"
                onClick={() => setAction('payment')}
                disabled={value <= 0}
                className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Plus className="w-3.5 h-3.5" />
                تسجيل دفع للشركة
              </button>
            )}
            <button
              type="button"
              onClick={() => setAction('adjust')}
              className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              تصحيح المبلغ
            </button>
          </div>
        </div>
      )}
      {!balance && !owed && (
        <p className="text-xs text-[var(--c-text-2)]">يُسجَّل سعر كل شحنة مدفوعًا ({payMethodLabel(saved.payMethod)}) عند استلامها، ولا يتبقى مبلغ مستحق للشركة.</p>
      )}
      {low && (
        <p className="flex items-center gap-1.5 rounded-container bg-amber-50 text-amber-800 p-2.5 text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          الرصيد أقل من {formatMoney(saved.lowBalanceAt ?? 0)}. أضف رصيدًا قبل الشحنات القادمة.
        </p>
      )}
      {shortfall > 0 && !low && (
        <p className="text-xs text-amber-800">
          ينقص التأمين {formatMoney(shortfall)} عن المبلغ المتفق عليه ({formatMoney(saved.depositAmount ?? 0)}).
        </p>
      )}

      <div>
        <span className="block text-xs text-[var(--c-text-2)] pb-1.5 border-b border-[var(--c-brand)]/30">آخر الحركات</span>
        {list.length === 0 ? (
          <p className="text-xs text-[var(--c-muted)] pt-2">{loadFailed ? 'تعذّر تحميل الحركات. أعد فتح الصفحة.' : 'لا توجد حركات بعد. تظهر هنا كل شحنة وكل دفع أو إضافة رصيد.'}</p>
        ) : (
          <DetailsTable
            className="mt-2"
            headers={['الحركة', 'التفاصيل', 'الوقت', 'المبلغ', 'الرصيد بعدها']}
            rows={list.map((e) => [
              ENTRY_LABELS[e.kind],
              [payMethodLabel(e.channel), e.reference, e.note].filter(Boolean).join(' · ') || <NotAvailable />,
              <span className="text-[var(--c-text-2)]">
                <DateLines text={dateFmt.format(new Date(e.createdAt))} />
                {e.by ? ` · ${e.by}` : ''}
              </span>,
              <span className="whitespace-nowrap">
                {e.kind === 'adjust' && e.amount > 0 ? '+' : ''}
                {formatMoney(e.amount)}
              </span>,
              e.kind !== 'paid' ? <span className="whitespace-nowrap">{formatMoney(e.after)}</span> : <NotAvailable />,
            ])}
          />
        )}
      </div>

      <CarrierAccountDialog appId={appId} kind={action} onClose={() => setAction(null)} />
    </div>
  );
}
