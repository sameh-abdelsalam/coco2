import type { Integration } from '@/lib/integrations-store';
import { deviceCanConfirm, type PayDevice } from '@/lib/api/pay-gateway-api';

/**
 * CoCo Pay, the one optional payment gateway (owner, 2026-12-04): Vodafone Cash and InstaPay are
 * its two channels. The server keeps each channel as its own app; CoCo Pay itself is only the card
 * that groups them, installed when either channel is installed and on when either is on.
 */
export const COCO_PAY_ID = 'coco_pay';
export const TRANSFER_IDS = ['vodafone_cash', 'instapay'] as const;
export const isTransferId = (id: string) => (TRANSFER_IDS as readonly string[]).includes(id);

/** The CoCo Pay card built from its two channels as they are now. */
export function cocoPayApp(channels: Integration[]): Integration {
  const own = channels.filter((a) => isTransferId(a.id));
  return {
    id: COCO_PAY_ID,
    kind: 'payment',
    name: 'CoCo Pay',
    summary: 'يحوّل العميل بفودافون كاش أو انستا باي، ويتأكد الدفع تلقائيًا من هاتفك.',
    howItWorks: 'يفتح العميل صفحة الدفع فيرى المبلغ والأرقام، ويقرأ تطبيق CoCo Pay على هاتفك رسالة التحويل ويؤكد الطلب تلقائيًا.',
    mark: 'CoCo',
    tile: 'bg-[var(--c-brand)] text-[var(--c-on-brand)]',
    installed: own.some((a) => a.installed),
    enabled: own.some((a) => a.installed && a.enabled),
    settings: {},
  };
}

/** The longest transfer wait: a phone silent longer than this misses transfers. */
const SILENT_MS = 60 * 60 * 1000;

/** A phone that can confirm transfers now: setup finished, seen within the hour, permissions open, reader running. */
export const phoneReady = (devices: PayDevice[], now = Date.now()) => devices.some((d) => deviceCanConfirm(d, now, SILENT_MS));

/** What stops CoCo Pay confirming transfers now (empty when all is well). */
export function phoneWarnings(devices: PayDevice[], now = Date.now()): string[] {
  const live = devices.filter((d) => !d.revoked && d.setupAt);
  if (live.length === 0) return ['لا يوجد هاتف مربوط أكمل إعداد تطبيق CoCo Pay، فلا تتأكد التحويلات تلقائيًا.'];
  const out: string[] = [];
  if (!live.some((d) => d.lastSeenAt && now - new Date(d.lastSeenAt).getTime() < SILENT_MS))
    out.push('لم يتصل أي هاتف منذ أكثر من ساعة. افتح تطبيق CoCo Pay على الهاتف وتأكد من اتصاله بالإنترنت.');
  if (live.every((d) => Object.values(d.health?.permissions ?? {}).includes(false))) out.push('صلاحية مغلقة على أحد الهواتف. افتح التطبيق واسمح بها من خطوات الإعداد.');
  if (live.every((d) => d.health?.serviceRunning === false)) out.push('قراءة الرسائل متوقفة على أحد الهواتف. افتح التطبيق لتعمل من جديد.');
  return out;
}
