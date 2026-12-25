import React, { useState } from 'react';
import { META_AGE } from '@/lib/api/inbox-api';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, CircleDashed, PlugZap } from 'lucide-react';
import { Card } from '@/components/ui/card';
import type { FieldErrors } from '@/components/common/form';
import { PlatformsCard } from '@/components/settings/tracking/PlatformsCard';
import { isConnected, PLATFORMS, type Tracking } from '@/components/settings/tracking/tracking-config';
import { fetchChannels } from '@/lib/api/inbox-api';
import { currentUser } from '@/lib/api/session';
import { useLastSeen } from '@/lib/last-seen';
import { useSettingsDraft } from '@/lib/settings-draft';
import type { AdPlatform } from '@/lib/settings-store';
import { SocialCard, WhatsAppCard } from './MetaChannelsCards';
import { useMetaReturn } from './use-meta-return';

const PLATFORM_NAMES: Record<AdPlatform, string> = { meta: 'ميتا', tiktok: 'تيك توك', google: 'جوجل', snapchat: 'سناب شات' };

/** One line per connection: connected or not, so the whole picture shows at the top. */
function Summary({ items }: { items: { label: string; on: boolean | undefined }[] }) {
  return (
    <Card icon={PlugZap} title="ملخص الربط" description="كل ما يمكن ربطه بالمتجر، وما المربوط منه الآن.">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((i) => (
          <div key={i.label} className="flex items-center justify-between gap-2 rounded-control border border-[var(--c-line)] px-3 py-2 text-sm">
            <span className="text-[var(--c-text)]">{i.label}</span>
            {i.on === undefined ? null : i.on ? (
              <span className="inline-flex items-center gap-1 text-xs text-[var(--c-brand)]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                مربوط
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-[var(--c-muted)]">
                <CircleDashed className="w-3.5 h-3.5" />
                غير مربوط
              </span>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}

/**
 * «ربط القنوات» (owner, 2026-12-10): every connection of the store in one place, what is connected
 * and what is not. Each one asks only for its own permissions: WhatsApp, Facebook and Instagram, and
 * the ad platforms (Meta's ads connect lives in Meta's row). Pages that need a connection send the
 * merchant here (ConnectFirst).
 */
export const ChannelsPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const [reload, setReload] = useState(0);
  const again = () => setReload((n) => n + 1);
  const finishing = useMetaReturn(again);
  // Follows Meta's area live: a connect, a disconnect or a link needing a reconnect shows at once.
  const seen = useLastSeen('meta-channels', fetchChannels, { areas: ['meta'], again: reload, maxAge: META_AGE });
  const channels = seen.data ?? undefined;
  const { draft, setDraft, errors, show, partOf } = useSettingsDraft();
  const t = draft.tracking;
  const set = (p: Partial<Tracking>) => setDraft((d) => ({ ...d, tracking: { ...d.tracking, ...p } }));

  if (currentUser()?.role !== 'owner')
    return (
      <Card icon={PlugZap} title="ربط القنوات" description="ربط واتساب وفيسبوك وإنستجرام ومنصات الإعلانات.">
        <p className="text-xs text-[var(--c-text-2)]">ربط القنوات متاح لمالك المتجر فقط.</p>
      </Card>
    );

  // Meta is connected automatically; a typed platform needs its pixel id while it is on.
  const validatePlatform = (k: AdPlatform) => {
    const e: FieldErrors = {};
    if (k !== 'meta' && t[k].enabled && !t[k].id) e['tracking-' + k] = `اكتب معرّف البكسل لمنصة ${PLATFORM_NAMES[k]} أو أوقف تتبعها.`;
    return show(e);
  };
  const has = (kind: (k: string) => boolean) => (channels ? channels.some((c) => kind(c.kind) && c.status === 'connected') : undefined);
  const props = { channels, error: seen.error || undefined, finishing, onChanged: again };

  return (
    <div className="space-y-3 pb-8">
      <Summary
        items={[
          { label: 'واتساب', on: has((k) => k === 'whatsapp') },
          { label: 'تأكيد الطلبات عبر واتساب', on: channels ? channels.some((c) => c.confirmations && c.status === 'connected') : undefined },
          { label: 'فيسبوك وإنستجرام', on: has((k) => k !== 'whatsapp') },
          ...PLATFORMS.map((p) => ({ label: `إعلانات ${PLATFORM_NAMES[p.key]}`, on: isConnected(t[p.key]) })),
        ]}
      />
      <WhatsAppCard {...props} />
      <SocialCard {...props} />
      <PlatformsCard
        errors={errors}
        t={t}
        set={set}
        openPlatform={(params.get('platform') as AdPlatform | null) ?? null}
        onPlatformOpened={() => setParams({}, { replace: true, state: { tab: true } })}
        sectionOf={partOf('tracking')}
        validate={validatePlatform}
      />
    </div>
  );
};
