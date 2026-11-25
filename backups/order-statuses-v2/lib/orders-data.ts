import { INITIAL_PRODUCTS } from '@/lib/products-data'
import { getShippingPrice } from '@/lib/order-catalog'
import type { ConfirmationCheck, DeliveryStatusId, FullOrder, MoneyEntry, OrderAttribution, OrderEvent, OrderItem, PaymentPlan, TransferCheck } from '@/types'

/**
 * Sample data until the backend is connected: Egyptian customers and orders that cover every
 * delivery status, payment plan, payment status and confirmation state, with their money ledger
 * and activity log. Returns, collections, damaged goods and transfers point to these orders.
 * Labels and the payment status are computed by orders-store (withDerived).
 */

export interface SampleCustomer {
  name: string
  phone: string
  altPhone?: string
  hasWhatsApp: boolean
  governorate: string
  address: string
  /** Delivery history before the orders below. */
  delivered: number
  refused: number
}

export const SAMPLE_CUSTOMERS: SampleCustomer[] = [
  { name: 'محمد عبد الرحمن', phone: '01001234567', hasWhatsApp: true, governorate: 'القاهرة', address: 'مدينة نصر، شارع عباس العقاد، عمارة 15، الدور الثالث', delivered: 24, refused: 0 },
  { name: 'سارة أحمد', phone: '01112223344', altPhone: '01001112233', hasWhatsApp: true, governorate: 'الجيزة', address: 'الدقي، شارع التحرير، عمارة 8، شقة 12', delivered: 11, refused: 1 },
  { name: 'كريم محمود', phone: '01223334455', hasWhatsApp: false, governorate: 'الإسكندرية', address: 'سموحة، شارع فوزي معاذ، برج 3، شقة 9', delivered: 6, refused: 2 },
  { name: 'منة الله سمير', phone: '01556667788', hasWhatsApp: true, governorate: 'الدقهلية', address: 'المنصورة، شارع الجمهورية، بجوار مسجد النصر', delivered: 3, refused: 4 },
  { name: 'يوسف إبراهيم', phone: '01287654321', hasWhatsApp: true, governorate: 'الشرقية', address: 'الزقازيق، حي القومية، شارع طلبة عويضة', delivered: 0, refused: 0 },
  { name: 'نورهان طارق', phone: '01098765432', hasWhatsApp: true, governorate: 'القليوبية', address: 'بنها، شارع فريد ندا، عمارة الصفا، الدور الخامس', delivered: 15, refused: 1 },
  { name: 'أحمد علي', phone: '01023520699', hasWhatsApp: true, governorate: 'القاهرة', address: 'المعادي، شارع 9، عمارة 22، شقة 4', delivered: 31, refused: 0 },
  { name: 'هبة مصطفى', phone: '01145678901', hasWhatsApp: true, governorate: 'الغربية', address: 'طنطا، شارع البحر، أمام بنك مصر', delivered: 7, refused: 3 },
  { name: 'عمر خالد', phone: '01234567890', hasWhatsApp: true, governorate: 'أسيوط', address: 'أسيوط الجديدة، المجاورة الثانية، عمارة 40', delivered: 2, refused: 0 },
  { name: 'ياسمين فؤاد', phone: '01067891234', hasWhatsApp: true, governorate: 'الجيزة', address: 'الشيخ زايد، الحي الثامن، فيلا 17', delivered: 19, refused: 0 },
  { name: 'مصطفى حسن', phone: '01511122233', hasWhatsApp: false, governorate: 'المنيا', address: 'المنيا، شارع الكورنيش، عمارة النيل', delivered: 1, refused: 2 },
  { name: 'دينا ماهر', phone: '01188899900', hasWhatsApp: true, governorate: 'الإسماعيلية', address: 'الإسماعيلية، حي الشيخ زايد، شارع الثلاثيني', delivered: 9, refused: 0 },
  { name: 'إسلام رجب', phone: '01277788899', hasWhatsApp: true, governorate: 'سوهاج', address: 'سوهاج، شارع أحمد عرابي، بجوار المحكمة', delivered: 0, refused: 1 },
  { name: 'رنا عادل', phone: '01033344455', hasWhatsApp: true, governorate: 'القاهرة', address: 'التجمع الخامس، الحي الأول، فيلا 102', delivered: 12, refused: 0 },
  { name: 'محمود جمال', phone: '01122233311', hasWhatsApp: true, governorate: 'البحيرة', address: 'دمنهور، شارع عبد السلام الشاذلي', delivered: 4, refused: 1 },
  { name: 'آية حسين', phone: '01599988877', hasWhatsApp: true, governorate: 'بورسعيد', address: 'بورسعيد، حي الشرق، شارع 23 يوليو', delivered: 8, refused: 0 },
  { name: 'طارق سليمان', phone: '01200011122', hasWhatsApp: true, governorate: 'أسوان', address: 'أسوان، شارع السوق، عمارة الواحة', delivered: 1, refused: 0 },
  { name: 'شيماء نبيل', phone: '01011100099', hasWhatsApp: true, governorate: 'المنوفية', address: 'شبين الكوم، شارع جمال عبد الناصر', delivered: 5, refused: 5 },
]

const SOURCES = {
  direct: { label: 'المتجر مباشرة', color: 'bg-[#E5F5EB] text-[#007E33] border-[#00A844]/30' },
  meta: { label: 'Meta Ads', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  tiktok: { label: 'TikTok Ads', color: 'bg-stone-100 text-stone-900 border-stone-300' },
  whatsapp: { label: 'متجر واتساب', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  google: { label: 'Google Ads', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  snapchat: { label: 'Snapchat Ads', color: 'bg-yellow-50 text-yellow-800 border-yellow-200' },
} as const

const CARRIERS: Record<string, string> = {
  bosta: 'بوسطة',
  aramex: 'أرامكس',
  private_company: 'شركة شحن خاصة',
  'courier:محمود علي': 'محمود علي',
  'courier:أحمد سعيد': 'أحمد سعيد',
}

/** One order line, priced from the sample catalog. */
const it = (name: string, variant: string | undefined, quantity = 1): OrderItem => {
  const v = INITIAL_PRODUCTS.find((p) => p.name === name)?.variants.find((x) => x.name === variant)
  return { name, variant, quantity, unitPrice: v?.price ?? 0 }
}

const ago = (hours: number) => new Date(Date.now() - hours * 3600_000)
const iso = (hours: number) => ago(hours).toISOString()
const day = (days: number) => new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10)
let seq = 0
const mid = () => `mn_s${++seq}`
const T = (amount: number, reference: string, channel = 'vodafone_cash', by = 'auto', hours = 20): MoneyEntry => ({ id: mid(), at: iso(hours), kind: 'transfer', amount, channel, reference, by })
const COD = (amount: number, carrier: string, hours = 10, note?: string): MoneyEntry => ({ id: mid(), at: iso(hours), kind: 'cod_collected', amount, channel: carrier, by: 'صاحب المتجر', note })
const REM = (amount: number, fee: number, reference: string, hours = 2): MoneyEntry => ({ id: mid(), at: iso(hours), kind: 'remittance', amount, fee, reference, by: 'صاحب المتجر' })
const REF = (amount: number, channel: string, reference: string, hours = 3): MoneyEntry => ({ id: mid(), at: iso(hours), kind: 'refund', amount, channel, reference, by: 'صاحب المتجر' })
const CREDIT = (amount: number, note: string): MoneyEntry => ({ id: mid(), at: iso(1), kind: 'credit', amount, note })
const COMP = (amount: number, reference: string): MoneyEntry => ({ id: mid(), at: iso(5), kind: 'compensation', amount, reference, by: 'صاحب المتجر' })

/** The steps an order went through to reach its status, as log lines. */
const PATH: Partial<Record<DeliveryStatusId, string[]>> = {
  confirmed: ['تم تأكيد الطلب وحجز القطع من المخزون'],
  processing: ['تم تأكيد الطلب وحجز القطع من المخزون', 'بدأ تجهيز الطلب'],
  with_courier: ['تم تأكيد الطلب وحجز القطع من المخزون', 'بدأ تجهيز الطلب', 'سُلّم الطلب إلى {carrier}'],
  delivery_failed: ['تم تأكيد الطلب وحجز القطع من المخزون', 'بدأ تجهيز الطلب', 'سُلّم الطلب إلى {carrier}'],
  delivered: ['تم تأكيد الطلب وحجز القطع من المخزون', 'بدأ تجهيز الطلب', 'سُلّم الطلب إلى {carrier}', 'تم التوصيل'],
  cancelled_before_ship: [],
  delivery_refused: ['تم تأكيد الطلب وحجز القطع من المخزون', 'بدأ تجهيز الطلب', 'سُلّم الطلب إلى {carrier}'],
  partial_return: ['تم تأكيد الطلب وحجز القطع من المخزون', 'بدأ تجهيز الطلب', 'سُلّم الطلب إلى {carrier}', 'تم التوصيل'],
  full_return: ['تم تأكيد الطلب وحجز القطع من المخزون', 'بدأ تجهيز الطلب', 'سُلّم الطلب إلى {carrier}', 'تم التوصيل'],
  exchanged: ['تم تأكيد الطلب وحجز القطع من المخزون', 'بدأ تجهيز الطلب', 'سُلّم الطلب إلى {carrier}', 'تم التوصيل'],
  lost: ['تم تأكيد الطلب وحجز القطع من المخزون', 'بدأ تجهيز الطلب', 'سُلّم الطلب إلى {carrier}'],
}

interface Spec {
  n: number
  c: number
  items: OrderItem[]
  status: DeliveryStatusId
  plan?: PaymentPlan
  /** Wallet used for wallet and deposit plans. */
  wallet?: string
  carrier?: string
  hours: number
  source?: keyof typeof SOURCES
  deposit?: number
  /** Money entries, built from the order total and the amount due at the door. */
  money?: (total: number, due: number) => MoneyEntry[]
  transfer?: (total: number) => TransferCheck
  confirmation?: ConfirmationCheck
  attempts?: number
  postponedUntil?: string
  postponedIndefinitely?: boolean
  resumeStatus?: DeliveryStatusId
  stockHeld?: boolean
  notes?: string
  /** Extra log lines after the path (newest last). */
  log?: { kind: OrderEvent['kind']; text: string }[]
  attribution?: OrderAttribution
  tracking?: string
  total?: number
}

function mk(s: Spec): FullOrder {
  const cu = SAMPLE_CUSTOMERS[s.c]
  const plan = s.plan ?? 'cod'
  const carrier = s.carrier ?? 'bosta'
  const carrierLabel = CARRIERS[carrier]
  const productsTotal = s.items.reduce((a, i) => a + i.unitPrice * i.quantity, 0)
  const shippingFee = carrier.startsWith('courier:') ? Math.max(getShippingPrice(cu.governorate) - 20, 0) : getShippingPrice(cu.governorate)
  const codFee = carrier === 'bosta' && plan !== 'wallet' ? 10 : 0
  const total = s.total ?? productsTotal + shippingFee + codFee
  const deposit = plan === 'deposit' ? s.deposit ?? shippingFee : undefined
  const prepaid = plan === 'wallet' ? total : deposit ?? 0
  const due = total - prepaid
  const ledger = s.money?.(total, due) ?? []
  const shipped = ['with_courier', 'delivery_failed', 'delivered', 'delivery_refused', 'partial_return', 'full_return', 'exchanged', 'lost'].includes(s.status) || (s.status === 'postponed' && s.resumeStatus === 'with_courier')
  const source = s.source ?? 'meta'
  const path = PATH[s.status === 'postponed' ? s.resumeStatus ?? 'confirmed' : s.status] ?? []
  const history: OrderEvent[] = [...path.map((text) => ({ kind: 'delivery' as const, text: text.replace('{carrier}', carrierLabel) })), ...(s.log ?? [])].map((e, i, all) => ({
    at: iso(Math.max(s.hours - ((i + 1) * s.hours) / (all.length + 1), 0.2)),
    ...e,
  }))
  const delivered = cu.delivered
  const refused = cu.refused
  return {
    id: `ord_${s.n}`,
    orderNumber: `#ORD-${10400 + s.n}`,
    date: ago(s.hours).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }),
    source,
    sourceLabel: SOURCES[source].label,
    sourceColor: SOURCES[source].color,
    customerName: cu.name,
    customerPhone: cu.phone,
    customerAltPhone: cu.altPhone,
    customerCity: cu.governorate,
    customerGovernorate: cu.governorate,
    customerAddress: cu.address,
    customerHasWhatsApp: cu.hasWhatsApp,
    customerDeliveredOrders: delivered,
    customerRefusedOrders: refused,
    customerOpenOrders: 0,
    deliverySuccessRate: delivered + refused ? Math.round((delivered / (delivered + refused)) * 100) : 100,
    items: s.items,
    itemsCount: s.items.reduce((a, i) => a + i.quantity, 0),
    itemsSummary: s.items.map((i) => i.name).join(' + '),
    total,
    currency: 'ج.م',
    paymentMethod: plan === 'wallet' ? 'online' : 'cod',
    paymentChannel: plan === 'cod' ? 'كاش' : s.wallet === 'instapay' ? 'انستا باي' : 'فودافون كاش',
    paymentPlan: plan,
    depositAmount: deposit,
    transfer: s.transfer?.(total),
    ledger,
    paymentStatus: 'unpaid',
    paymentStatusLabel: '',
    shippingFee,
    deliveryStatus: s.status,
    deliveryStatusLabel: '',
    deliveryAttempts: s.attempts,
    postponedUntil: s.postponedUntil,
    postponedIndefinitely: s.postponedIndefinitely,
    resumeStatus: s.resumeStatus,
    confirmation: s.confirmation ?? (s.status === 'new' ? { state: 'manual', channel: 'manual' } : { state: 'confirmed', channel: 'phone' }),
    stockHeld: s.stockHeld ?? !['new', 'cancelled_before_ship', 'delivery_refused', 'full_return', 'exchanged'].includes(s.status),
    notes: s.notes,
    carrier,
    carrierLabel,
    trackingNumber: s.tracking ?? (shipped ? `${carrier === 'aramex' ? 'AX' : carrier === 'bosta' ? 'BST' : 'TRK'}-${8490000 + s.n}` : '-'),
    attribution: s.attribution,
    history,
  }
}

const tr = (state: TransferCheck['state'], extra: Partial<TransferCheck> = {}, wallet = 'vodafone_cash') => (amount: number): TransferCheck => ({
  state,
  amount,
  channel: wallet,
  deadline: new Date(Date.now() + 8 * 60000).toISOString(),
  ...extra,
})

export const INITIAL_ORDERS_DATA: FullOrder[] = [
  /* ---------- new: every confirmation state ---------- */
  mk({ n: 1, c: 4, items: [it('حقيبة ظهر ذكية', 'رمادي')], status: 'new', hours: 0.3, source: 'tiktok', confirmation: { state: 'manual', channel: 'manual' } }),
  mk({ n: 2, c: 1, items: [it('عباية كريب سادة', 'أسود / 54')], status: 'new', hours: 1, source: 'whatsapp', confirmation: { state: 'waiting_reply', channel: 'whatsapp', sentAt: iso(1) }, log: [{ kind: 'message', text: 'أُرسلت رسالة التأكيد عبر واتساب، ومهلة الرد 6 ساعة' }] }),
  mk({ n: 3, c: 7, items: [it('قميص قطن أكسفورد', 'أبيض / L', 2)], status: 'new', hours: 9, confirmation: { state: 'no_reply', channel: 'whatsapp', sentAt: iso(9) }, log: [{ kind: 'message', text: 'أُرسلت رسالة التأكيد عبر واتساب' }, { kind: 'message', text: 'لم يرد العميل خلال 6 ساعة' }] }),
  mk({ n: 4, c: 5, items: [it('طقم كتان كاجوال', 'بيج / M')], status: 'new', hours: 3, source: 'google', confirmation: { state: 'change_requested', channel: 'whatsapp', sentAt: iso(3), customerNote: 'عايز المقاس L بدل M' }, log: [{ kind: 'message', text: 'طلب العميل تعديلًا عبر واتساب: عايز المقاس L بدل M' }] }),
  mk({ n: 5, c: 17, items: [it('نظارة شمسية بولارايزد', 'بني')], status: 'new', hours: 2, source: 'snapchat', confirmation: { state: 'declined', channel: 'whatsapp', sentAt: iso(2) }, log: [{ kind: 'message', text: 'طلب العميل إلغاء الطلب عبر واتساب' }] }),
  mk({ n: 6, c: 2, items: [it('محفظة جلد طبيعي', 'قياسي')], status: 'new', hours: 1.5, confirmation: { state: 'send_failed', channel: 'whatsapp' }, log: [{ kind: 'message', text: 'تعذّر إرسال رسالة التأكيد: الرقم ليس عليه واتساب' }] }),
  mk({ n: 7, c: 13, items: [it('فستان مخمل مطرز', 'كحلي / M'), it('ساعة يد أوتوماتيك', 'ذهبي')], status: 'new', hours: 4, source: 'meta', confirmation: { state: 'call_needed', channel: 'whatsapp', sentAt: iso(4) }, log: [{ kind: 'message', text: 'أكد العميل عبر واتساب، والطلب يحتاج اتصالًا هاتفيًا أيضًا لأن قيمته كبيرة' }] }),

  /* ---------- new: waiting for a wallet transfer ---------- */
  mk({ n: 8, c: 9, items: [it('ساعة يد أوتوماتيك', 'فضي')], status: 'new', plan: 'wallet', hours: 0.05, source: 'direct', transfer: tr('awaiting'), confirmation: { state: 'manual', channel: 'manual' } }),
  mk({ n: 9, c: 11, items: [it('عطر فرنسي رجالي', '50 مل')], status: 'new', plan: 'wallet', wallet: 'instapay', hours: 0.2, transfer: tr('checking', { reference: 'IP-90210' }, 'instapay'), log: [{ kind: 'money', text: 'كتب العميل رقم العملية IP-90210، وجارٍ التحقق' }] }),
  mk({ n: 10, c: 3, items: [it('حذاء جلد كاجوال', 'أسود / 43')], status: 'new', plan: 'deposit', hours: 2, transfer: tr('failed', { failReason: 'لم يصل التحويل خلال 10 دقيقة' }), log: [{ kind: 'money', text: 'فشل الدفع: لم يصل التحويل خلال 10 دقيقة' }] }),
  mk({ n: 11, c: 12, items: [it('طقم أطفال قطن', 'أزرق / 6 سنوات', 2)], status: 'new', plan: 'wallet', hours: 5, source: 'tiktok', transfer: tr('failed', { failReason: 'رقم العملية لا يطابق أي تحويل', reference: 'VF-00000' }), log: [{ kind: 'money', text: 'فشل الدفع: رقم العملية لا يطابق أي تحويل' }] }),

  /* ---------- confirmed and processing ---------- */
  mk({ n: 12, c: 0, items: [it('طقم كتان كاجوال', 'بيج / L'), it('حذاء جلد كاجوال', 'بني / 42')], status: 'confirmed', hours: 6, notes: 'الاتصال قبل التوصيل بساعة، وتغليف الطقم كهدية.', attribution: { source: 'facebook', medium: 'paid_social', campaign: 'summer-linen', content: 'video-1' } }),
  mk({ n: 13, c: 3, items: [it('عباية كريب سادة', 'رمادي / 54')], status: 'confirmed', plan: 'deposit', deposit: 150, hours: 8, money: () => [T(150, 'VF-55120', 'vodafone_cash', 'auto', 7.5)], transfer: tr('matched', { reference: 'VF-55120' }), log: [{ kind: 'money', text: 'تأكد التحويل تلقائيًا: 150 ج.م عبر فودافون كاش، رقم العملية VF-55120' }] }),
  mk({ n: 14, c: 6, items: [it('نظارة شمسية بولارايزد', 'أسود')], status: 'processing', plan: 'wallet', wallet: 'instapay', hours: 10, money: (t) => [T(t, 'IP-44821', 'instapay', 'auto', 9.8)], transfer: tr('matched', { reference: 'IP-44821' }, 'instapay'), confirmation: { state: 'confirmed', channel: 'trusted' } }),
  mk({ n: 15, c: 9, items: [it('حقيبة ظهر ذكية', 'أسود', 2)], status: 'processing', carrier: 'courier:محمود علي', hours: 12, source: 'whatsapp' }),

  /* ---------- with the courier, failed attempts, postponed ---------- */
  mk({ n: 16, c: 13, items: [it('فستان مخمل مطرز', 'أسود / M')], status: 'with_courier', hours: 26 }),
  mk({ n: 17, c: 15, items: [it('عباية كريب سادة', 'أسود / 56')], status: 'with_courier', plan: 'deposit', carrier: 'aramex', hours: 30, money: (_t, _d) => [T(80, 'VF-33019', 'vodafone_cash', 'auto', 29)], deposit: 80, transfer: tr('matched', { reference: 'VF-33019' }) }),
  mk({ n: 18, c: 10, items: [it('قميص قطن أكسفورد', 'وردي / XL')], status: 'delivery_failed', attempts: 1, carrier: 'private_company', hours: 40, log: [{ kind: 'delivery', text: 'تعذّر التسليم، المحاولة 1 من 3: العميل لا يرد' }] }),
  mk({ n: 19, c: 17, items: [it('ساعة يد أوتوماتيك', 'ذهبي')], status: 'delivery_failed', attempts: 3, hours: 70, log: [{ kind: 'delivery', text: 'تعذّر التسليم، المحاولة 1 من 3: العميل لا يرد' }, { kind: 'delivery', text: 'تعذّر التسليم، المحاولة 2 من 3: الهاتف مغلق' }, { kind: 'delivery', text: 'تعذّر التسليم، المحاولة 3 من 3: العنوان غير واضح. انتهت المحاولات، ويمكنك تسجيل رفض الاستلام' }] }),
  mk({ n: 20, c: 1, items: [it('طقم أطفال قطن', 'أزرق / 4 سنوات')], status: 'postponed', resumeStatus: 'confirmed', postponedUntil: day(3), hours: 20, log: [{ kind: 'delivery', text: `تأجيل الطلب حتى ${day(3)}: العميل طلب التأجيل، والقطع محجوزة` }] }),
  mk({ n: 21, c: 14, items: [it('حذاء جلد كاجوال', 'أسود / 44')], status: 'postponed', resumeStatus: 'with_courier', postponedIndefinitely: true, hours: 50, log: [{ kind: 'delivery', text: 'تأجيل الطلب لأجل غير مسمى: العميل مسافر، والقطع محجوزة' }] }),
  mk({ n: 22, c: 5, items: [it('محفظة جلد طبيعي', 'قياسي', 2)], status: 'postponed', resumeStatus: 'confirmed', postponedUntil: day(0), stockHeld: false, hours: 72, log: [{ kind: 'delivery', text: `تأجيل الطلب حتى ${day(0)}: العميل طلب موعدًا آخر، وأُعيدت القطع إلى المخزون` }] }),

  /* ---------- delivered: cash with the carrier, remitted, short, prepaid ---------- */
  mk({ n: 23, c: 0, items: [it('ساعة يد أوتوماتيك', 'فضي'), it('محفظة جلد طبيعي', 'قياسي')], status: 'delivered', hours: 50, money: (_t, d) => [COD(d, 'بوسطة', 20)] }),
  mk({ n: 24, c: 9, items: [it('طقم كتان كاجوال', 'أبيض / L')], status: 'delivered', hours: 140, money: (_t, d) => [COD(d, 'بوسطة', 120), REM(d, 45, 'BST-55821', 30)] }),
  mk({ n: 25, c: 6, items: [it('عطر فرنسي رجالي', '50 مل', 2)], status: 'delivered', carrier: 'aramex', hours: 160, money: (_t, d) => [COD(d, 'أرامكس', 130), REM(d - 100, 50, 'AX-REM-7731', 40)] }),
  mk({ n: 26, c: 15, items: [it('شنطة يد حريمي', 'بيج')], status: 'delivered', plan: 'wallet', hours: 90, money: (t) => [T(t, 'VF-21007', 'vodafone_cash', 'auto', 89)], transfer: tr('matched', { reference: 'VF-21007' }) }),
  mk({ n: 27, c: 11, items: [it('طقم أطفال قطن', 'أزرق / 6 سنوات', 3)], status: 'delivered', carrier: 'courier:أحمد سعيد', hours: 30, money: (_t, d) => [COD(d - 60, 'أحمد سعيد', 25, 'خصم اتفقت عليه مع العميل')], log: [{ kind: 'delivery', text: 'تم التوصيل وحصّل المندوب أقل من المطلوب (خصم اتفقت عليه مع العميل)' }] }),

  /* ---------- cancelled ---------- */
  mk({ n: 28, c: 8, items: [it('قميص قطن أكسفورد', 'أزرق / M')], status: 'cancelled_before_ship', stockHeld: false, hours: 30, log: [{ kind: 'delivery', text: 'أُلغي الطلب قبل الشحن: طلب مكرر' }] }),
  mk({ n: 29, c: 12, items: [it('نظارة شمسية بولارايزد', 'أسود')], status: 'cancelled_before_ship', plan: 'wallet', stockHeld: false, hours: 26, money: (t) => [T(t, 'VF-61200', 'vodafone_cash', 'auto', 25)], transfer: tr('matched', { reference: 'VF-61200' }), log: [{ kind: 'delivery', text: 'أُلغي الطلب قبل الشحن: العميل ألغى. مستحق للعميل المبلغ كاملًا' }] }),
  mk({ n: 30, c: 16, items: [it('حقيبة ظهر ذكية', 'رمادي')], status: 'cancelled_before_ship', plan: 'wallet', wallet: 'instapay', stockHeld: false, hours: 100, money: (t) => [T(t, 'IP-11843', 'instapay', 'auto', 99), REF(t, 'انستا باي', 'IP-RF-0921', 60)], transfer: tr('matched', { reference: 'IP-11843' }, 'instapay'), log: [{ kind: 'delivery', text: 'أُلغي الطلب قبل الشحن: المنتج غير متوفر' }, { kind: 'money', text: 'رُدّ المبلغ للعميل عبر انستا باي، رقم العملية IP-RF-0921' }] }),

  /* ---------- refused, returned, exchanged ---------- */
  mk({ n: 31, c: 3, items: [it('حذاء جلد كاجوال', 'بني / 42')], status: 'delivery_refused', hours: 80, log: [{ kind: 'return', text: 'سُجّلت حالة رفض استلام (1 حذاء جلد كاجوال)' }] }),
  mk({ n: 32, c: 7, items: [it('عباية كريب سادة', 'أسود / 54')], status: 'delivery_refused', plan: 'deposit', deposit: 100, hours: 60, money: () => [T(100, 'VF-70011', 'vodafone_cash', 'auto', 59)], transfer: tr('matched', { reference: 'VF-70011' }), log: [{ kind: 'return', text: 'سُجّلت حالة رفض استلام، ودفع العميل عربونًا 100 ج.م' }] }),
  mk({ n: 33, c: 0, items: [it('قميص قطن أكسفورد', 'أبيض / L', 2), it('محفظة جلد طبيعي', 'قياسي')], status: 'partial_return', hours: 200, money: (_t, d) => [COD(d, 'بوسطة', 180), REM(d, 50, 'BST-60112', 150)], log: [{ kind: 'return', text: 'سُجّلت حالة مرتجع (1 قميص قطن أكسفورد)' }] }),
  mk({ n: 34, c: 5, items: [it('عطر فرنسي رجالي', '50 مل')], status: 'full_return', plan: 'wallet', hours: 220, money: (t) => [T(t, 'VF-80810', 'vodafone_cash', 'auto', 219), REF(320, 'فودافون كاش', 'VF-RF-3310', 100)], transfer: tr('matched', { reference: 'VF-80810' }), log: [{ kind: 'return', text: 'سُجّلت حالة مرتجع (1 عطر فرنسي رجالي) - الزجاجة وصلت مكسورة' }] }),
  mk({ n: 35, c: 9, items: [it('طقم كتان كاجوال', 'بيج / M')], status: 'exchanged', hours: 180, money: (_t, d) => [COD(d, 'بوسطة', 160)], log: [{ kind: 'exchange', text: 'سُجّلت حالة استبدال (1 طقم كتان كاجوال)' }, { kind: 'exchange', text: 'أُنشئ طلب الاستبدال #ORD-10436' }] }),
  mk({ n: 36, c: 9, items: [it('طقم كتان كاجوال', 'أبيض / L')], status: 'with_courier', plan: 'deposit', hours: 20, deposit: 520, money: () => [CREDIT(520, 'قيمة القطع المرتجعة من الطلب #ORD-10435')], notes: 'طلب استبدال للطلب #ORD-10435', log: [{ kind: 'exchange', text: 'طلب استبدال للطلب #ORD-10435، وحُجزت القطع البديلة' }] }),

  /* ---------- lost shipments ---------- */
  mk({ n: 37, c: 2, items: [it('نظارة شمسية بولارايزد', 'أسود', 2)], status: 'lost', carrier: 'aramex', hours: 120, log: [{ kind: 'delivery', text: 'سُجّلت الشحنة مفقودة أو تالفة لدى أرامكس: رقم الشكوى AX-C-4410' }] }),
  mk({ n: 38, c: 14, items: [it('ساعة يد أوتوماتيك', 'ذهبي')], status: 'lost', hours: 300, money: () => [COMP(390, 'BST-COMP-118')], log: [{ kind: 'delivery', text: 'سُجّلت الشحنة مفقودة لدى بوسطة' }, { kind: 'money', text: 'وصل تعويض 390 ج.م من بوسطة' }] }),
]
