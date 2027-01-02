import { META_AGE, fetchAdsLink, fetchChannels } from '@/lib/api/inbox-api';
import { currentUser } from '@/lib/api/session';
import { usePayGateway } from '@/lib/api/pay-gateway-api';
import { fetchOfficialConfirm, fetchWATemplates } from '@/lib/api/whatsapp-api';
import { COCO_PAY_ID, shownAccounts } from '@/lib/coco-pay';
import { useCollection } from '@/lib/collection';
import { integrationsStore } from '@/lib/integrations-store';
import { useLastSeen } from '@/lib/last-seen';
import type { Need } from '@/components/common/NeedsConnection';

/**
 * What a setting needs before it works (owner, 2027-01-02: everywhere, not WhatsApp only), or nothing
 * when it works now. While the state is being read nothing is locked, so no lock flashes on a visit.
 * Meta's state is the owner's to read: a team member sees no lock, and the server still checks.
 */
const LIVE = { areas: ['meta'], maxAge: META_AGE };
const mine = <T>(load: () => Promise<T>) => (currentUser()?.role === 'owner' ? load() : Promise.resolve(null));

/**
 * The store's WhatsApp number, and one of `templates` (their keys) approved by Meta. `purpose` finishes
 * «للتمكن من ...».
 */
export function useWhatsAppNeed(purpose: string, templates: string[] = []): Need | undefined {
  const number = useLastSeen('wa-official', () => mine(fetchOfficialConfirm), LIVE).data;
  const messages = useLastSeen('wa-templates', () => mine(fetchWATemplates), LIVE).data;
  if (!number) return undefined;
  if (!number.channelId && !number.quickLinked)
    return { text: `يجب ربط رقم واتساب واختياره للتأكيد أولًا للتمكن من ${purpose}.`, to: '/settings/whatsapp', label: 'ربط رقم واتساب' };
  if (!number.channelId || !templates.length || !messages) return undefined;
  const wanted = messages.templates.filter((t) => templates.includes(t.key));
  if (!wanted.length || wanted.some((t) => t.status === 'APPROVED')) return undefined;
  const group = templates[0].startsWith('cart_') ? 'templates-carts' : 'templates';
  return { text: `يجب أن توافق Meta على رسالة «${wanted[0].title}» أولًا للتمكن من ${purpose}.`, to: `/settings/${group}`, label: 'حالة الرسالة' };
}

/** A connected Facebook page or Instagram account. */
export function useSocialNeed(purpose: string): Need | undefined {
  const channels = useLastSeen('meta-channels', () => mine(fetchChannels), LIVE).data;
  if (!channels || channels.some((c) => c.kind !== 'whatsapp')) return undefined;
  return { text: `يجب ربط صفحة فيسبوك أو حساب إنستجرام أولًا للتمكن من ${purpose}.`, to: '/settings/social', label: 'ربط الصفحة' };
}

/** An ad account linked through Meta: its catalog and its audiences. */
export function useMetaAdsNeed(purpose: string): Need | undefined {
  const link = useLastSeen('meta-ads', () => mine(fetchAdsLink), LIVE).data;
  if (!link || (link.status === 'connected' && link.adAccountId)) return undefined;
  return { text: `يجب ربط حساب الإعلانات من Meta واختياره أولًا للتمكن من ${purpose}.`, to: '/settings/platforms?platform=meta', label: 'ربط حساب الإعلانات' };
}

/** CoCo Pay installed with a phone linked, and for `account` a way to transfer the customer sees. */
export function useCocoPayNeed(what: 'phone' | 'account', purpose: string): Need | undefined {
  const [apps] = useCollection(integrationsStore);
  const { loaded, devices } = usePayGateway();
  const app = apps.find((a) => a.id === COCO_PAY_ID);
  if (!app?.installed) return { text: `يجب تركيب كوكو باي وربط هاتف به أولًا للتمكن من ${purpose}.`, to: '/settings/coco-pay', label: 'تركيب كوكو باي' };
  // A store already showing it stays able to change it while its phone is away.
  if (loaded && !devices.length && !app.enabled) return { text: `يجب ربط هاتف بكوكو باي أولًا للتمكن من ${purpose}.`, to: '/settings/coco-pay', label: 'ربط هاتف' };
  if (what === 'account' && !shownAccounts(app.settings).length)
    return { text: `يجب إضافة طريقة تحويل ظاهرة للعميل أولًا للتمكن من ${purpose}.`, to: '/settings/transfers', label: 'إضافة طريقة' };
  return undefined;
}
