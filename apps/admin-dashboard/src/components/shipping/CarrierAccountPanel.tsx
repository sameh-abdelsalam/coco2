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
 * balance or the amount owed, the actions that fit the mode, and the latest movements. When the
 * draft mode differs from the saved one, it asks to save first, so an action never hits the wrong
 * account.
 */
export function CarrierAccountPanel({ appId, draft }: { appId: string; draft: ShippingBilling }) {
  const [apps] = useCollection(integrationsStore);
  const [entries] = useCollection(carrierAccountStore);
  const [action, setAction] = useState<AccountAction['kind'] | null>(null);
  const saved = apps.find((a) => a.id === appId)?.settings.billing;

  useEffect(() => {
    loadCarrierAccount(appId).then((error) => error && notify.error('تعذّر تحميل حركات حساب الشركة', { description: error }));
  }, [appId]);

  const draftHasAccount = usesBalance(draft) || usesOwed(draft) || draft.mode === 'per_shipment';
  if (!draftHasAccount) return null;
  const changed = !saved || saved.mode !== draft.mode || (draft.mode === 'per_shipment' && saved.payTiming !== draft.payTiming);
  if (changed)
    return (
      <p className="rounded-container bg-[#F4FBF7] border border-[#C8C8C8] p-3 text-xs text-[#555555] max-w-2xl">
        احفظ الإعدادات أولًا، ثم يظهر هنا حساب الشركة وحركاته.
      </p>
    );

  const balance = usesBalance(saved);
  const owed = usesOwed(saved);
  const list = entries.filter((e) => e.appId === appId).slice(0, 10);
  const low = isLowBalance(saved);
  const shortfall = depositShortfall(saved);
  const value = balance ? saved.balance ?? 0 : saved.owed ?? 0;

  return (
    <div className="rounded-container border border-[#C8C8C8] bg-[#F4FBF7] p-3 sm:p-4 space-y-3 max-w-3xl">
      {(balance || owed) && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-9 h-9 rounded-icon bg-white text-[#0F9D58] flex items-center justify-center shrink-0 border border-[#C8C8C8]">
            <Wallet className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-[10rem]">
            <span className="block text-xs text-[#555555]">{balance ? 'الرصيد الحالي لدى الشركة' : 'المبلغ المستحق للشركة'}</span>
            <span className={cn('block text-lg', balance && value < 0 ? 'text-rose-700' : balance ? 'text-[#0B5E3B]' : 'text-amber-700')}>{formatMoney(value)}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {balance && (
              <button type="button" onClick={() => setAction('topup')} className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs bg-[#0F9D58] text-white hover:bg-[#0B5E3B] cursor-pointer">
                <Plus className="w-3.5 h-3.5" />
                إضافة رصيد
              </button>
            )}
            {owed && (
              <button type="button" onClick={() => setAction('payment')} disabled={value <= 0} className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs bg-[#0F9D58] text-white hover:bg-[#0B5E3B] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
                <Plus className="w-3.5 h-3.5" />
                تسجيل دفع للشركة
              </button>
            )}
            <button type="button" onClick={() => setAction('adjust')} className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs bg-white border border-[#A8A8A8] text-[#333333] cursor-pointer">
              <Pencil className="w-3.5 h-3.5" />
              تصحيح المبلغ
            </button>
          </div>
        </div>
      )}
      {!balance && !owed && (
        <p className="text-xs text-[#555555]">
          يُسجَّل سعر كل شحنة مدفوعًا ({payMethodLabel(saved.payMethod)}) عند استلامها، ولا يتبقى مبلغ مستحق للشركة.
        </p>
      )}
      {low && (
        <p className="flex items-center gap-1.5 rounded-container bg-amber-50 text-amber-800 p-2.5 text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          الرصيد أقل من {formatMoney(saved.lowBalanceAt ?? 0)}. أضف رصيدًا قبل الشحنات القادمة.
        </p>
      )}
      {shortfall > 0 && !low && (
        <p className="text-xs text-amber-800">ينقص التأمين {formatMoney(shortfall)} عن المبلغ المتفق عليه ({formatMoney(saved.depositAmount ?? 0)}).</p>
      )}

      <div>
        <span className="block text-xs text-[#555555] pb-1.5 border-b border-[#0F9D58]/30">آخر الحركات</span>
        {list.length === 0 ? (
          <p className="text-xs text-[#737373] pt-2">لا توجد حركات بعد. تظهر هنا كل شحنة وكل دفع أو إضافة رصيد.</p>
        ) : (
          <ul>
            {list.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 py-2 text-xs border-b border-[#0F9D58]/15 last:border-b-0">
                <span className="min-w-0">
                  <span className="text-[#333333]">{ENTRY_LABELS[e.kind]}</span>
                  {(e.channel || e.reference || e.note) && (
                    <span className="text-[#737373]"> · {[payMethodLabel(e.channel), e.reference, e.note].filter(Boolean).join(' · ')}</span>
                  )}
                  <span className="block text-[#737373]">
                    {dateFmt.format(new Date(e.createdAt))}
                    {e.by ? ` · ${e.by}` : ''}
                  </span>
                </span>
                <span className="text-left whitespace-nowrap">
                  <span className="block text-[#333333]">{e.kind === 'adjust' && e.amount > 0 ? '+' : ''}{formatMoney(e.amount)}</span>
                  {e.kind !== 'paid' && <span className="block text-[#737373]">بعدها: {formatMoney(e.after)}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <CarrierAccountDialog appId={appId} kind={action} onClose={() => setAction(null)} />
    </div>
  );
}
