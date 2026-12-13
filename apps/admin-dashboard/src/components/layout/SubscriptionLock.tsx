import React from 'react';
import { Lock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { currentUser } from '@/lib/api/session';

/** In place of every page while the subscription ended unpaid (owner 2026-12-11); data is kept. */
export const SubscriptionLock: React.FC<{ trial: boolean; suspended?: boolean }> = ({ trial, suspended }) => {
  const navigate = useNavigate();
  const owner = currentUser()?.role === 'owner';
  if (suspended)
    return (
      <Card icon={Lock} title="المتجر موقوف" description="أوقفت إدارة المنصة هذا المتجر، وكل البيانات محفوظة.">
        <p className="text-sm text-[var(--c-text-2)]">المتجر لا يستقبل طلبات جديدة الآن. للاستفسار تواصل مع دعم كوكو أوردرز، ويعود المتجر للعمل فور إعادة تشغيله.</p>
      </Card>
    );
  return (
    <Card icon={Lock} title={trial ? 'انتهت الفترة التجريبية' : 'انتهى الاشتراك'} description="المتجر متوقف حتى دفع الاشتراك، وكل البيانات محفوظة.">
      <div className="space-y-3 text-sm text-[var(--c-text-2)]">
        <p>المتجر لا يستقبل طلبات جديدة، والرسائل التلقائية متوقفة. بعد الدفع يعود كل شيء للعمل فورًا.</p>
        <p>إذا لم يُدفع الاشتراك خلال 3 أيام يُغلق المتجر، وتُحذف بياناته بعد {trial ? 30 : 90} يومًا من الإغلاق.</p>
        {owner ? (
          <button
            type="button"
            onClick={() => navigate('/settings/subscription')}
            className="motion-micro motion-press inline-flex items-center px-4 py-2 rounded-control bg-[var(--c-brand)] hover:bg-[var(--c-brand-hover)] text-[var(--c-on-brand)] font-medium cursor-pointer"
          >
            ادفع الاشتراك
          </button>
        ) : (
          <p>لدفع الاشتراك تواصل مع مالك المتجر.</p>
        )}
      </div>
    </Card>
  );
};
