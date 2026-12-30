// Privacy policy page: in the chosen language. The text lives in src/privacy-content.ts.
import { privacyAr, privacyEn } from '../privacy-content';
import { PolicyPageView } from './PolicyLayout';

export function PrivacyPage() {
  return <PolicyPageView ar={privacyAr} en={privacyEn} />;
}
