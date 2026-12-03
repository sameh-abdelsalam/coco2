import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Wallet } from 'lucide-react';
import { cn } from 'cn';
import { useCollection } from '@/lib/collection';
import { integrationsStore } from '@/lib/integrations-store';
import { BILLING_MODES, depositShortfall, isLowBalance, usesBalance, usesOwed } from '@/lib/carrier-billing';
import { formatMoney } from '@/lib/money';

/**
 * The store's accounts with shipping companies that hold money or a debt: a prepaid balance, a
 * deposit, a monthly invoice, or shipments paid later. Each opens the company's settings, where
 * top-ups and payments are recorded. Companies paid from their collections are in the table.
 */
export function CarrierAccountsCard() {
  const navigate = useNavigate();
  const [apps] = useCollection(integrationsStore);
  const accounts = apps.filter((a) => a.kind === 'shipping' && a.installed && (usesBalance(a.settings.billing) || usesOwed(a.settings.billing)));
  if (accounts.length === 0) return null;
  return (
    <section className="motion-enter bg-white rounded-surface border border-[#DEE0ED] shadow-xs p-4 sm:p-5 space-y-3">
      <header className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-icon bg-[#252943] text-[#C9E825] flex items-center justify-center shrink-0">
          <Wallet className="w-4 h-4" />
        </div>
        <div>
          <h2 className="text-sm sm:text-base text-[#252943]">حساباتك لدى شركات الشحن</h2>
          <p className="text-xs text-[#252943] mt-0.5">الرصيد المتبقي أو المبلغ المستحق لكل شركة. اضغط على الشركة لإضافة رصيد أو تسجيل دفع.</p>
        </div>
      </header>
      <div className="motion-stagger grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {accounts.map((a) => {
          const b = a.settings.billing!;
          const balance = usesBalance(b);
          const value = balance ? (b.balance ?? 0) : (b.owed ?? 0);
          const low = isLowBalance(b);
          const shortfall = depositShortfall(b);
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => navigate(`/shipping/${a.id}`)}
              className={cn(
                'motion-micro motion-press text-right rounded-container border p-3 cursor-pointer',
                low ? 'bg-[#F1F2F8] border-[#3A4EFB]' : 'bg-[#FFFFFF] border-[#DEE0ED]',
              )}
            >
              <span className="block text-xs text-[#252943]">{a.name}</span>
              <span className="block text-xs text-[#252943]">
                {BILLING_MODES.find((m) => m.id === b.mode)?.label}: {balance ? 'الرصيد المتبقي' : 'المستحق للشركة'}
              </span>
              <span className={cn('block text-base mt-1', balance && value < 0 ? 'text-[#252943]' : low ? 'text-[#252943]' : balance ? 'text-[#252943]' : 'text-[#252943]')}>
                {formatMoney(value)}
              </span>
              {low && (
                <span className="mt-1 flex items-center gap-1 text-xs text-[#252943]">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  أقل من {formatMoney(b.lowBalanceAt!)}، أضف رصيدًا
                </span>
              )}
              {!low && shortfall > 0 && <span className="mt-1 block text-xs text-[#252943]">ينقص التأمين {formatMoney(shortfall)}</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}
