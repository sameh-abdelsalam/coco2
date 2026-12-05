// Data deletion instructions page: Arabic and English.
// The text lives in src/data-deletion-content.ts.
import { dataDeletionAr, dataDeletionEn } from '../data-deletion-content';
import { PolicyPageView } from './PolicyLayout';

export function DataDeletionPage() {
  return <PolicyPageView ar={dataDeletionAr} en={dataDeletionEn} />;
}
