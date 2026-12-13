// The payment methods CoCo Orders turns on at EasyKash (services/api/internal/billing/billing.go paymentOptions:
// card = Visa, Mastercard, Meeza; wallet = Vodafone, Orange, Etisalat Cash; Fawry; Aman; Apple Pay), with original
// logos in src/assets/payments (Visa, Mastercard, Apple Pay from Iconify «logos», the rest from easykash.net).
// Shown on the pricing section for gateway compliance. Badges stay white on the dark page.

// Built with the site, so their addresses are right under any base path.
const FILES = import.meta.glob<string>('../assets/payments/*', { eager: true, query: '?url', import: 'default' });

// cls: a logo whose image has wide empty margins is scaled up inside the same badge.
const LOGOS: { src: string; alt: string; cls?: string }[] = [
  { src: 'visa.svg', alt: 'Visa', cls: 'scale-[0.75]' },
  { src: 'mastercard.svg', alt: 'Mastercard' },
  { src: 'meeza.webp', alt: 'ميزة (Meeza)' },
  { src: 'vodafone_cash.webp', alt: 'فودافون كاش', cls: 'scale-[1.4]' },
  { src: 'orange_cash.webp', alt: 'أورنج كاش', cls: 'scale-[1.4]' },
  { src: 'etisalat_cash.webp', alt: 'اتصالات كاش', cls: 'scale-[1.4]' },
  { src: 'fawry.svg', alt: 'فوري' },
  { src: 'aman.svg', alt: 'أمان' },
  { src: 'applepay.svg', alt: 'Apple Pay' },
  { src: 'easykash.webp', alt: 'إيزي كاش (EasyKash)' },
];

// An endless scrolling strip (owner, 2026-12-13): the list twice in a row, moved by half its width, never stops.
export function PaymentBadgesRow() {
  const items = [...LOGOS, ...LOGOS];
  return (
    <div className="logo-marquee relative overflow-hidden" dir="ltr">
      <div className="logo-marquee-track flex w-max gap-3">
        {items.map(({ src, alt, cls }, i) => (
          <span
            key={i}
            aria-hidden={i >= LOGOS.length || undefined}
            className="w-28 h-10 px-5 py-2 shrink-0 bg-[#fff] border border-white/20 shadow-sm inline-flex items-center justify-center"
            title={alt}
          >
            {/* Not lazy: an image with no width yet, in a strip that clips, would never be asked for. */}
            <img src={FILES[`../assets/payments/${src}`]} alt={alt} className={`h-full w-auto max-w-full object-contain ${cls ?? ''}`} />
          </span>
        ))}
      </div>
    </div>
  );
}
