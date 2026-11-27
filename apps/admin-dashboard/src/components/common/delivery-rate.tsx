/** Shared delivery-rate display used by the orders and customers tables. */

/** Advice shown in the delivery-rate accordion. */
export const getDeliveryAdvice = (rate: number) => {
  if (rate >= 90) return 'عميل موثوق، يمكن شحن الطلب مباشرة.';
  if (rate >= 75) return 'عميل جيد، يفضل تأكيد الطلب قبل الشحن.';
  return 'نسبة رفض مرتفعة، أكّد الطلب هاتفيا واطلب دفعًا جزئيًا قبل الشحن.';
};

/** Circle with the delivery rate inside: green from 90%, amber from 75%, red below. */
export const renderRateCircle = (rate: number) => {
  // Bigger ring inside the same 32px box, so the number never touches it (owner, 2026-11-26).
  const radius = 14.4;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (rate / 100) * circumference;

  let strokeColor = '#00A844';
  let textColor = '#007E33';
  let circleBg = '#E5F5EB';

  if (rate < 75) {
    strokeColor = '#EF4444';
    textColor = '#B91C1C';
    circleBg = '#FEF2F2';
  } else if (rate < 90) {
    strokeColor = '#F59E0B';
    textColor = '#B45309';
    circleBg = '#FFFBEB';
  }

  return (
    <div
      className="relative inline-flex items-center justify-center"
      title={`نسبة الاستلام: ${rate}%`}
    >
      <svg className="w-8 h-8 -rotate-90 transform" viewBox="0 0 32 32">
        <circle
          cx="16"
          cy="16"
          r={radius}
          className="stroke-[#C5CED9]/60"
          strokeWidth="2"
          fill={circleBg}
        />
        <circle
          cx="16"
          cy="16"
          r={radius}
          stroke={strokeColor}
          strokeWidth="2"
          fill="transparent"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
        />
      </svg>
      <span
        className="absolute text-[8.5px] font-bold tracking-tighter select-none font-['flat-jooza'] leading-none"
        style={{ color: textColor }}
      >
        {rate}%
      </span>
    </div>
  );
};
