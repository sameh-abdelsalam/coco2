import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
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
    <Card
      icon={Wallet}
      title="حساباتك لدى شركات الشحن"
      description="الرصيد المتبقي أو المبلغ المستحق لكل شركة. اضغط على الشركة لإضافة رصيد أو تسجيل دفع."
      bodyClassName="p-4 sm:p-5 space-y-3"
    >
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
                low ? 'bg-amber-50 border-amber-300' : 'bg-[var(--c-surface-2)] border-[var(--c-line)]',
              )}
            >
              <span className="block text-xs text-[var(--c-text)]">{a.name}</span>
              <span className="block text-xs text-[var(--c-text-2)]">
                {BILLING_MODES.find((m) => m.id === b.mode)?.label}: {balance ? 'الرصيد المتبقي' : 'المستحق للشركة'}
              </span>
              <span className={cn('block text-base mt-1', balance && value < 0 ? 'text-rose-700' : low ? 'text-amber-800' : balance ? 'text-[var(--c-brand)]' : 'text-amber-700')}>
                {formatMoney(value)}
              </span>
              {low && (
                <span className="mt-1 flex items-center gap-1 text-xs text-amber-800">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  أقل من {formatMoney(b.lowBalanceAt!)}، أضف رصيدًا
                </span>
              )}
              {!low && shortfall > 0 && <span className="mt-1 block text-xs text-amber-800">ينقص التأمين {formatMoney(shortfall)}</span>}
            </button>
          );
        })}
      </div>
    </Card>
  );
}
