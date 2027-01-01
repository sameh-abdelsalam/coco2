// Privacy policy of the CoCo Pay app (Google Play links here). The text lives in src/coco-pay-privacy-content.ts.
import { cocoPayPrivacyAr, cocoPayPrivacyEn } from '../coco-pay-privacy-content';
import { PolicyPageView } from './PolicyLayout';

export function CocoPayPrivacyPage() {
  return <PolicyPageView ar={cocoPayPrivacyAr} en={cocoPayPrivacyEn} />;
}
