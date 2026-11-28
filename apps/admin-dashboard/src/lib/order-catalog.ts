import type { Product } from '@/lib/products-data'

/**
 * Fixed lists for creating orders: Egypt's governorates (names only; prices are always the
 * merchant's own, see shippingQuote) and the product catalog helpers.
 */

export const GOVERNORATES: { name: string }[] = [
  { name: 'القاهرة' },
  { name: 'الجيزة' },
  { name: 'الإسكندرية' },
  { name: 'القليوبية' },
  { name: 'الشرقية' },
  { name: 'الدقهلية' },
  { name: 'الغربية' },
  { name: 'المنوفية' },
  { name: 'البحيرة' },
  { name: 'كفر الشيخ' },
  { name: 'دمياط' },
  { name: 'بورسعيد' },
  { name: 'الإسماعيلية' },
  { name: 'السويس' },
  { name: 'الفيوم' },
  { name: 'بني سويف' },
  { name: 'المنيا' },
  { name: 'أسيوط' },
  { name: 'سوهاج' },
  { name: 'قنا' },
  { name: 'الأقصر' },
  { name: 'أسوان' },
  { name: 'البحر الأحمر' },
  { name: 'مطروح' },
  { name: 'شمال سيناء' },
  { name: 'جنوب سيناء' },
  { name: 'الوادي الجديد' },
]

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

/** Normalizes Egyptian mobile numbers: digits only, without the +20 / 0020 prefix. */
export const normalizePhone = (phone: string) => {
  const digits = phone.replace(/\D/g, '')
  if (digits.startsWith('0020')) return '0' + digits.slice(4)
  if (digits.startsWith('20') && digits.length === 12) return '0' + digits.slice(2)
  return digits
}

