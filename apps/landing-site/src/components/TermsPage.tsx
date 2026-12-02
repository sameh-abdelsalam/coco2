// Terms and conditions page: Arabic and English.
// The text lives in src/terms-content.ts.
import { termsAr, termsEn } from '../terms-content';
import { PolicyPageView } from './PolicyLayout';

export function TermsPage() {
  return <PolicyPageView ar={termsAr} en={termsEn} />;
}
