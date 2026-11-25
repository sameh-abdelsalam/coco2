import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Wallet } from 'lucide-react';
import { cn } from 'cn';
import { useCollection } from '@/lib/collection';
import { integrationsStore } from '@/lib/integrations-store';
import { formatMoney } from '@/lib/money';

/**
 * Shipping companies paid by a prepaid balance or a monthly invoice: what is left or owed, with a
 * warning when a balance goes below its alert amount. Companies paid from their collections are
 * shown in the table instead, so they are not listed here.
 */
export function CarrierAccountsCard() {
  const navigate = useNavigate();
  const [apps] = useCollection(integrationsStore);
  const accounts = apps.filter((a) => a.kind === 'shipping' && a.installed && a.settings.billing && a.settings.billing.mode !== 'deduct');
  if (accounts.length === 0) return null;
  return (
    <section className="motion-enter bg-white rounded-surface border border-[#C5CED9] shadow-xs p-4 sm:p-5 space-y-3">
      <header className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-icon bg-[#E5F5EB] text-[#00A844] flex items-center justify-center shrink-0">
          <Wallet className="w-4 h-4" />
        </div>
        <div>
          <h2 className="text-sm sm:text-base font-bold text-[#17212F]">حساباتك لدى شركات الشحن</h2>
          <p className="text-xs text-[#526174] mt-0.5">الرصيد المدفوع مقدمًا يُخصم منه ثمن كل شحنة، والفاتورة الشهرية تُجمع فيها مصاريف الشحنات.</p>
        </div>
      </header>
      <div className="motion-stagger grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {accounts.map((a) => {
          const b = a.settings.billing!;
          const prepaid = b.mode === 'prepaid';
          const value = prepaid ? b.balance ?? 0 : b.owed ?? 0;
          const low = prepaid && b.lowBalanceAt !== undefined && value < b.lowBalanceAt;
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => navigate(`/shipping/${a.id}`)}
              className={cn('motion-micro motion-press text-right rounded-container border p-3 cursor-pointer', low ? 'bg-rose-50 border-rose-300' : 'bg-[#F7F9FB] border-[#E1E7EE]')}
            >
              <span className="block text-xs font-bold text-[#17212F]">{a.name}</span>
              <span className="block text-[11px] text-[#526174]">{prepaid ? 'الرصيد المتبقي' : 'مستحق في فاتورة الشهر'}</span>
              <span className={cn('block text-base font-bold mt-1', low ? 'text-rose-700' : prepaid ? 'text-[#007E33]' : 'text-amber-700')}>{formatMoney(value)}</span>
              {low && (
                <span className="mt-1 flex items-center gap-1 text-[11px] font-bold text-rose-700">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  أقل من {formatMoney(b.lowBalanceAt!)}، اشحن رصيدًا
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
