// Payment method badges for EasyKash, Visa, Mastercard, Meeza, InstaPay, and Mobile Wallets.
// Displayed on the pricing section and footer to fulfill payment gateway compliance.

export function VisaBadge({ className = 'h-6' }: { className?: string }) {
  return (
    <div className={`bg-white border border-[#C8C8C8] px-2.5 py-1 inline-flex items-center justify-center ${className}`} title="Visa">
      <svg viewBox="0 0 48 16" className="h-4 w-auto" fill="none">
        <path
          d="M19.5 1.5L14.2 14.5H10.5L6.4 4.5C6.1 3.5 5.8 3.1 5 2.6C3.8 1.8 1.8 1.1 0 0.7L0.1 0.2H7.9C9 0.2 9.9 0.9 10.1 2.2L12 12.3L15.9 1.5H19.5ZM36.8 10C36.8 6.2 31.6 6 31.6 4.3C31.6 3.7 32.2 3.1 33.4 2.9C34 2.8 35.6 2.7 37.3 3.5L38 0.4C37 0.1 35.7 0 34.1 0C29.9 0 27 2.2 27 5.4C27 7.7 29.1 9 30.7 9.8C32.3 10.6 32.9 11.1 32.9 11.8C32.9 12.9 31.5 13.4 30.2 13.4C28.1 13.4 26.8 12.9 25.8 12.4L25 15.6C26.1 16.1 28 16.5 30 16.5C34.4 16.5 36.8 14.3 36.8 10ZM47.6 14.5H50.8L48 1.5H45.2C44.3 1.5 43.6 2 43.3 2.7L37 14.5H41.6L42.5 12H48.1L47.6 14.5ZM43.8 8.6L45.5 3.8L46.5 8.6H43.8ZM26.2 1.5L22.6 14.5H18.2L21.8 1.5H26.2Z"
          fill="#1434CB"
        />
      </svg>
    </div>
  );
}

export function MastercardBadge({ className = 'h-6' }: { className?: string }) {
  return (
    <div className={`bg-white border border-[#C8C8C8] px-2.5 py-1 inline-flex items-center justify-center ${className}`} title="Mastercard">
      <svg viewBox="0 0 32 20" className="h-4 w-auto" fill="none">
        <circle cx="10" cy="10" r="9" fill="#EB001B" />
        <circle cx="22" cy="10" r="9" fill="#F79E1B" fillOpacity="0.85" />
      </svg>
    </div>
  );
}

export function MeezaBadge({ className = 'h-6' }: { className?: string }) {
  return (
    <div className={`bg-white border border-[#C8C8C8] px-2.5 py-1 inline-flex items-center justify-center gap-1 ${className}`} title="ميزة (Meeza)">
      <span className="text-[11px] font-sans text-[#006A4E]" dir="ltr">
        meeza
      </span>
      <div className="w-2 h-2 rounded-full bg-[#E57E25]" />
    </div>
  );
}

export function WalletsBadge({ className = 'h-6' }: { className?: string }) {
  return (
    <div className={`bg-white border border-[#C8C8C8] px-2.5 py-1 inline-flex items-center justify-center gap-1 ${className}`} title="المحافظ الإلكترونية">
      <span className="text-[11px] text-[#333333]">المحافظ الذكية</span>
      <span className="text-[10px] text-brand-dark bg-brand-soft px-1">كاش</span>
    </div>
  );
}

export function InstaPayBadge({ className = 'h-6' }: { className?: string }) {
  return (
    <div className={`bg-white border border-[#C8C8C8] px-2.5 py-1 inline-flex items-center justify-center gap-1 ${className}`} title="انستا باي">
      <span className="text-[11px] text-[#6A1B9A]" dir="ltr">
        InstaPay
      </span>
    </div>
  );
}

export function EasyKashBadge({ className = 'h-6' }: { className?: string }) {
  return (
    <div className={`bg-white border border-brand px-2.5 py-1 inline-flex items-center justify-center gap-1.5 ${className}`} title="إيزي كاش - EasyKash">
      <span className="text-[11px] text-brand-dark" dir="ltr">
        EasyKash
      </span>
      <span className="text-[10px] text-[#555555]">إيزي كاش</span>
    </div>
  );
}

export function PaymentBadgesRow({ light = false }: { light?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <VisaBadge />
      <MastercardBadge />
      <MeezaBadge />
      <WalletsBadge />
      <InstaPayBadge />
      <EasyKashBadge />
      <div className={`text-xs ${light ? 'text-white/70' : 'text-[#737373]'} flex items-center gap-1 ps-2`}>
        <span>مدفوعات آمنة 100% عبر إيزي كاش</span>
      </div>
    </div>
  );
}
