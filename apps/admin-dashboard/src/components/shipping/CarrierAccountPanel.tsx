import { DetailsTable, NotAvailable } from '@/components/data-table';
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

const dateFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/**
 * The store's account with a shipping company, from the saved company (not the page's draft): the
 * balance or the amount owed, the actions that fit the mode, and the latest movements. A chosen
 * mode saves itself (`useBillingAutosave`); until it is complete the panel waits, so an action never
 * hits the wrong account.
 */
export function CarrierAccountPanel({ appId, draft }: { appId: string; draft: ShippingBilling }) {
  const [apps] = useCollection(integrationsStore);
  const [entries] = useCollection(carrierAccountStore);
  const [action, setAction] = useState<AccountAction['kind'] | null>(null);
  const saved = apps.find((a) => a.id === appId)?.settings.billing;

  // A failed load must not read as "no movements yet".
  const [loadFailed, setLoadFailed] = useState(false);
  useEffect(() => {
    let live = true;
    loadCarrierAccount(appId).then((error) => {
      if (!live) return;
      setLoadFailed(!!error);
      if (error) notify.error('تعذّر تحميل حركات حساب الشركة', { description: error });
    });
    return () => void (live = false);
  }, [appId]);

  const draftHasAccount = usesBalance(draft) || usesOwed(draft) || draft.mode === 'per_shipment';
  if (!draftHasAccount) return null;
  const changed = !saved || saved.mode !== draft.mode || (draft.mode === 'per_shipment' && saved.payTiming !== draft.payTiming);
  if (changed)
    return (
      <p className="rounded-container bg-[#FFFFFF] border border-[#D4D4D4] p-3 text-xs text-[#000000] max-w-2xl">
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
    <div className="rounded-container border border-[#D4D4D4] bg-[#FFFFFF] p-3 sm:p-4 space-y-3">
      {(balance || owed) && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-9 h-9 rounded-icon bg-white text-[#000000] flex items-center justify-center shrink-0 border border-[#D4D4D4]">
            <Wallet className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-[10rem]">
            <span className="block text-xs text-[#000000]">{balance ? 'الرصيد الحالي لدى الشركة' : 'المبلغ المستحق للشركة'}</span>
            <span className={cn('block text-lg', balance && value < 0 ? 'text-[#000000]' : balance ? 'text-[#000000]' : 'text-[#000000]')}>{formatMoney(value)}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {balance && (
              <button
                type="button"
                onClick={() => setAction('topup')}
                className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs bg-[#1DB954] text-[#000000] hover:bg-[#1ED760] cursor-pointer"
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
                className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs bg-[#1DB954] text-[#000000] hover:bg-[#1ED760] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Plus className="w-3.5 h-3.5" />
                تسجيل دفع للشركة
              </button>
            )}
            <button
              type="button"
              onClick={() => setAction('adjust')}
              className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs bg-white border border-[#1ED760] text-[#000000] cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              تصحيح المبلغ
            </button>
          </div>
        </div>
      )}
      {!balance && !owed && <p className="text-xs text-[#000000]">يُسجَّل سعر كل شحنة مدفوعًا ({payMethodLabel(saved.payMethod)}) عند استلامها، ولا يتبقى مبلغ مستحق للشركة.</p>}
      {low && (
        <p className="flex items-center gap-1.5 rounded-container bg-[#F2F2F2] text-[#000000] p-2.5 text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          الرصيد أقل من {formatMoney(saved.lowBalanceAt ?? 0)}. أضف رصيدًا قبل الشحنات القادمة.
        </p>
      )}
      {shortfall > 0 && !low && (
        <p className="text-xs text-[#000000]">
          ينقص التأمين {formatMoney(shortfall)} عن المبلغ المتفق عليه ({formatMoney(saved.depositAmount ?? 0)}).
        </p>
      )}

      <div>
        <span className="block text-xs text-[#000000] pb-1.5 border-b border-[#D4D4D4]">آخر الحركات</span>
        {list.length === 0 ? (
          <p className="text-xs text-[#000000] pt-2">{loadFailed ? 'تعذّر تحميل الحركات. أعد فتح الصفحة.' : 'لا توجد حركات بعد. تظهر هنا كل شحنة وكل دفع أو إضافة رصيد.'}</p>
        ) : (
          <DetailsTable
            className="mt-2"
            headers={['الحركة', 'التفاصيل', 'الوقت', 'المبلغ', 'الرصيد بعدها']}
            rows={list.map((e) => [
              ENTRY_LABELS[e.kind],
              [payMethodLabel(e.channel), e.reference, e.note].filter(Boolean).join(' · ') || <NotAvailable />,
              <span className="text-[#000000]">
                {dateFmt.format(new Date(e.createdAt))}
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
