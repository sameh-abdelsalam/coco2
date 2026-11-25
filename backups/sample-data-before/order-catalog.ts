import type { Product } from '@/lib/products-data'

/**
 * Static data for creating orders: Egyptian governorates with their default
 * shipping price, the product catalog, payment channels and known customers.
 * Replace with API data when the backend is connected.
 */

export const GOVERNORATES: { name: string; shipping: number }[] = [
  { name: 'القاهرة', shipping: 60 },
  { name: 'الجيزة', shipping: 60 },
  { name: 'الإسكندرية', shipping: 70 },
  { name: 'القليوبية', shipping: 65 },
  { name: 'الشرقية', shipping: 75 },
  { name: 'الدقهلية', shipping: 75 },
  { name: 'الغربية', shipping: 75 },
  { name: 'المنوفية', shipping: 75 },
  { name: 'البحيرة', shipping: 75 },
  { name: 'كفر الشيخ', shipping: 80 },
  { name: 'دمياط', shipping: 80 },
  { name: 'بورسعيد', shipping: 80 },
  { name: 'الإسماعيلية', shipping: 80 },
  { name: 'السويس', shipping: 80 },
  { name: 'الفيوم', shipping: 85 },
  { name: 'بني سويف', shipping: 85 },
  { name: 'المنيا', shipping: 90 },
  { name: 'أسيوط', shipping: 95 },
  { name: 'سوهاج', shipping: 100 },
  { name: 'قنا', shipping: 100 },
  { name: 'الأقصر', shipping: 105 },
  { name: 'أسوان', shipping: 110 },
  { name: 'البحر الأحمر', shipping: 115 },
  { name: 'مطروح', shipping: 115 },
  { name: 'شمال سيناء', shipping: 120 },
  { name: 'جنوب سيناء', shipping: 120 },
  { name: 'الوادي الجديد', shipping: 125 },
]

export const getShippingPrice = (governorate: string) =>
  GOVERNORATES.find((g) => g.name === governorate)?.shipping ?? 0

export interface CatalogProduct {
  id: string
  name: string
  variants: string[]
  price: number
  image?: string
}

/** Builds the create-order catalog from the shared products store. */
export const toCatalog = (products: Product[]): CatalogProduct[] => products.map((p) => ({
  id: p.id,
  name: p.name,
  variants: p.variants.map((x) => x.name),
  price: Math.min(...p.variants.map((x) => x.price)),
  image: p.image,
}))

export const PAYMENT_CHANNELS = [
  { id: 'cash', label: 'كاش' },
  { id: 'vodafone_cash', label: 'فودافون كاش' },
  { id: 'etisalat_cash', label: 'اتصالات كاش' },
  { id: 'orange_money', label: 'أورانج موني' },
  { id: 'instapay', label: 'انستا باي' },
] as const

export type PaymentChannel = (typeof PAYMENT_CHANNELS)[number]['id']

export interface KnownCustomer {
  phone: string
  name: string
  hasWhatsApp: boolean
  governorate: string
  address: string
}

/** Customers from previous orders, looked up by mobile number. */
export const KNOWN_CUSTOMERS: KnownCustomer[] = [
  { phone: '01001234567', name: 'محمد عبد الرحمن', hasWhatsApp: true, governorate: 'القاهرة', address: 'مدينة نصر، شارع عباس العقاد، عمارة 15، الدور الثالث' },
  { phone: '01112223344', name: 'سارة أحمد', hasWhatsApp: true, governorate: 'الجيزة', address: 'الدقي، شارع التحرير، عمارة 8، شقة 12' },
  { phone: '01223334455', name: 'كريم محمود', hasWhatsApp: false, governorate: 'الإسكندرية', address: 'سموحة، شارع فوزي معاذ، برج 3' },
]

/** Normalizes Egyptian mobile numbers: digits only, without the +20 / 0020 prefix. */
export const normalizePhone = (phone: string) => {
  const digits = phone.replace(/\D/g, '')
  if (digits.startsWith('0020')) return '0' + digits.slice(4)
  if (digits.startsWith('20') && digits.length === 12) return '0' + digits.slice(2)
  return digits
}

export const findKnownCustomer = (phone: string) => {
  const p = normalizePhone(phone)
  return p.length >= 11 ? KNOWN_CUSTOMERS.find((c) => c.phone === p) : undefined
}
