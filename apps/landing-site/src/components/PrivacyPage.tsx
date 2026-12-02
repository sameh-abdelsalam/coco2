// Privacy policy page: the Arabic policy, then the English one with the Google user data section.
// The text lives in src/privacy-content.ts.
import { googleDataSection, privacyAr, privacyEn } from '../privacy-content';
import { PolicyPageView } from './PolicyLayout';

export function PrivacyPage() {
  return <PolicyPageView ar={privacyAr} en={privacyEn} extraEn={googleDataSection} />;
}
