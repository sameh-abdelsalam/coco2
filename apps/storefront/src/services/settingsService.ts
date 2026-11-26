export interface WebsiteStoreSettings {
  id: string;
  brandName: string;
  merchantWalletName: string;
  merchantWalletPhone: string;
  brandTagline: string;
  brandPhone: string;
  brandAddress: string;
  shippingPolicy: string;
  returnPolicy: string;
}

const RECORD_ID = 'main_settings_01';

export const DEFAULT_WEBSITE_SETTINGS: WebsiteStoreSettings = {
  id: RECORD_ID,
  brandName: 'BigBoyz RC',
  merchantWalletName: 'فودافون كاش',
  merchantWalletPhone: '01012345678',
  brandTagline: 'عالم سيارات الريموت كونترول والدريفت والرالي في مصر',
  brandPhone: '01012345678',
  brandAddress: 'القاهرة - مصر',
  shippingPolicy: 'توصيل سريع لجميع المحافظات خلال 24 - 48 ساعة مع ميزة معاينة وتجربة الشحنة قبل الدفع للمندوب',
  returnPolicy: 'إمكانية الاستبدال والاسترجاع خلال 14 يوماً من تاريخ الاستلام بشرط أن تكون السيارة بحالتها الأصلية دون استخدام وفي عبوتها',
};

export async function fetchLiveStoreSettings(): Promise<WebsiteStoreSettings> {
  return DEFAULT_WEBSITE_SETTINGS;
}

export function getLiveStoreSettings(): WebsiteStoreSettings {
  return DEFAULT_WEBSITE_SETTINGS;
}

