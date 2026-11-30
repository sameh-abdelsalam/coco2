// Refund and cancellation policy page: Arabic and English.
// The text lives in src/refund-content.ts.
import { refundAr, refundEn } from "../refund-content";
import { PolicyPageView } from "./PolicyLayout";

export function RefundPage() {
  return <PolicyPageView ar={refundAr} en={refundEn} />;
}
