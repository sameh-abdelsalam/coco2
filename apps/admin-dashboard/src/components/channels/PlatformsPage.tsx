import { useSearchParams } from 'react-router-dom';
import type { FieldErrors } from '@/components/common/form';
import { PlatformsCard } from '@/components/settings/tracking/PlatformsCard';
import type { Tracking } from '@/components/settings/tracking/tracking-config';
import { useSettingsDraft } from '@/lib/settings-draft';
import type { AdPlatform } from '@/lib/settings-store';

const NAMES: Record<AdPlatform, string> = { meta: 'ميتا', tiktok: 'تيك توك', google: 'جوجل', snapchat: 'سناب شات' };

/** Settings > منصات الإعلانات; `?platform=` brings one platform's card on screen. */
export function PlatformsPage() {
  const [params, setParams] = useSearchParams();
  const { draft, setDraft, errors, show, partOf } = useSettingsDraft();
  const t = draft.tracking;
  // Meta is connected automatically; a typed platform needs its pixel id while it is on.
  const validate = (k: AdPlatform) => {
    const e: FieldErrors = {};
    if (k !== 'meta' && t[k].enabled && !t[k].id) e['tracking-' + k] = `اكتب معرّف البكسل لمنصة ${NAMES[k]} أو أوقف تتبعها.`;
    return show(e);
  };
  return (
    <PlatformsCard
      errors={errors}
      t={t}
      set={(p: Partial<Tracking>) => setDraft((d) => ({ ...d, tracking: { ...d.tracking, ...p } }))}
      openPlatform={(params.get('platform') as AdPlatform | null) ?? null}
      onPlatformOpened={() => setParams({}, { replace: true, state: { tab: true } })}
      sectionOf={partOf('tracking')}
      validate={validate}
    />
  );
}
