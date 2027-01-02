import { countWords } from '@/lib/count-words';
import { useState } from 'react';
import { META_AGE } from '@/lib/api/inbox-api';
import { UsersRound } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { StatusNote } from '@/components/data-table/status-note';
import { fetchAudiences, setAudience, type AudienceKind, type MetaAudience } from '@/lib/api/inbox-api';
import { errorMessage } from '@/lib/api/client';
import { ConnectFirst, NeedsConnection } from '@/components/common/NeedsConnection';
import { useLastSeen } from '@/lib/last-seen';
import { useMetaAdsNeed } from '@/lib/needs';
import { notify } from '@/lib/notify';
import { formatCairoTime } from '@/lib/order-dates';

const COPY: Record<AudienceKind, { label: string; description: string }> = {
  buyers: {
    label: 'العملاء الذين استلموا طلباتهم',
    description: 'تُرسل إلى Meta مع جمهور مشابه لهم في مصر، لاستهداف أشخاص يشبهون من يشترون ويستلمون فعلًا.',
  },
  refusers: {
    label: 'العملاء كثيرو رفض الاستلام',
    description: 'لاستبعادهم من الإعلانات، فلا يُنفق على من يرفض الطلبات.',
  },
  carts: {
    label: 'أصحاب السلات المتروكة خلال 30 يومًا',
    description: 'لإعادة استهداف من بدأ الشراء ولم يكمله.',
  },
};

/**
 * Plan A6: the store's customer lists pushed to its Meta ad account as audiences, updated once a day.
 * Phones leave the server only encrypted one way (SHA-256). CoCo creates no ads: the merchant picks
 * these audiences in Ads Manager.
 */
export function MetaAudiencesCard() {
  const need = useMetaAdsNeed('إرسال قوائم العملاء إليه');
  const [reload, setReload] = useState(0);
  const { data: rows, error } = useLastSeen('meta-audiences', fetchAudiences, { areas: ['meta'], again: reload, maxAge: META_AGE });
  const [busy, setBusy] = useState<AudienceKind | null>(null);

  const toggle = async (a: MetaAudience, enabled: boolean) => {
    setBusy(a.kind);
    try {
      await setAudience(a.kind, enabled);
      notify.success(enabled ? 'ستُرسل القائمة إلى Meta خلال دقائق.' : 'توقف تحديث القائمة في Meta.');
      setReload((n) => n + 1);
    } catch (e) {
      notify.error('تعذّر الحفظ', { description: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card icon={UsersRound} title="جماهير Meta" description="قوائم من عملاء المتجر تُرسل إلى حسابك الإعلاني وتُحدّث يوميًا، لتختارها عند إنشاء الإعلانات في مدير الإعلانات.">
      {need && <ConnectFirst {...need} />}
      {!rows && !error ? (
        <div className="flex justify-center py-3">
          <DotsSpinner />
        </div>
      ) : !rows ? (
        <StatusNote tone="danger" text="تعذّر قراءة الجماهير." />
      ) : (
        <NeedsConnection locked={!!need}>
          {rows.map((a) => (
            <div key={a.kind} className="space-y-2">
              <Switch
                checked={a.enabled}
                disabled={busy === a.kind}
                onChange={(v) => void toggle(a, v)}
                label={COPY[a.kind]?.label ?? 'قائمة عملاء'}
                description={COPY[a.kind]?.description ?? ''}
              />
              {a.enabled && a.error && <StatusNote tone="danger" text={a.error} />}
              {a.enabled && !a.error && (
                <StatusNote
                  tone={a.syncedAt ? 'success' : 'waiting'}
                  text={
                    a.syncedAt
                      ? `آخر تحديث ${formatCairoTime(a.syncedAt)}: ${countWords(a.people, 'customer')}${a.lookalikeId ? '، والجمهور المشابه جاهز' : ''}.`
                      : 'ستُرسل القائمة إلى Meta خلال دقائق.'
                  }
                />
              )}
            </div>
          ))}
          <StatusNote tone="info" text="تُرسل أرقام الهواتف مشفّرة تشفيرًا لا يُفك، ولا تنشئ CoCo Orders أي إعلان. يتطلب الجمهور المشابه 100 عميل على الأقل." />
        </NeedsConnection>
      )}
    </Card>
  );
}
