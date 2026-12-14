import { CalendarX, CirclePause, LogIn, LogOut, type LucideIcon } from 'lucide-react';
import { BrandLogo } from '@/components/common/BrandLogo';
import { WhatsAppIcon } from '@/components/common/BrandIcons';
import { SubscriptionSettings } from '@/components/settings/SubscriptionSettings';
import { currentUser, logOut } from '@/lib/api/session';
import { useForcedLight } from '@/lib/color-mode';
import { whatsappLink } from '@/lib/phone';
import { PLATFORM_WHATSAPP } from '@/lib/site';

export type ClosedReason = 'trial' | 'ended' | 'suspended';

const TEXT: Record<ClosedReason, { icon: LucideIcon; title: string; lines: string[] }> = {
  trial: {
    icon: CalendarX,
    title: 'انتهت التجربة المجانية',
    lines: ['كل بيانات المتجر محفوظة. بعد اختيار الباقة والدفع يعود المتجر للعمل فورًا.', 'إذا لم يُدفع الاشتراك خلال 3 أيام يُغلق المتجر، وتُحذف بياناته بعد 30 يومًا من الإغلاق.'],
  },
  ended: {
    icon: CalendarX,
    title: 'انتهى الاشتراك',
    lines: ['كل بيانات المتجر محفوظة. بعد اختيار الباقة والدفع يعود المتجر للعمل فورًا.', 'إذا لم يُدفع الاشتراك خلال 3 أيام يُغلق المتجر، وتُحذف بياناته بعد 90 يومًا من الإغلاق.'],
  },
  suspended: {
    icon: CirclePause,
    title: 'المتجر موقوف من إدارة المنصة',
    lines: ['المتجر لا يستقبل طلبات جديدة الآن. لمعرفة السبب وإعادة التفعيل يلزم التواصل مع الإدارة.'],
  },
};

const plainBtn =
  'motion-micro motion-press inline-flex items-center justify-center gap-2 h-10 px-4 rounded-control border border-[var(--c-line-strong)] bg-[var(--c-surface)] text-sm text-[var(--c-text)] hover:bg-[var(--c-brand-soft)] cursor-pointer';

/**
 * The whole screen of a closed store, in place of the dashboard (owner, 2026-12-14): always the light
 * look, no side menu. The free week or the subscription ended: the plans and payment ways are on the
 * page, and a confirmed payment opens the dashboard by itself. Stopped by the platform: how to reach
 * it, and nothing about the subscription. `onBack` is the sign-in page's way back (nobody is signed in there).
 */
export function StoreClosedPage({ reason, onBack }: { reason: ClosedReason; onBack?: () => void }) {
  useForcedLight();
  const user = currentUser();
  const { icon: Icon, title, lines } = TEXT[reason];
  const canPay = reason !== 'suspended' && user?.role === 'owner';
  return (
    <main className="min-h-svh bg-[var(--c-page)] px-4 py-8 sm:py-12 flex flex-col items-center gap-8">
      <p className="text-2xl">
        <BrandLogo />
      </p>
      <section className={`motion-enter w-full max-w-xl text-center space-y-4 ${canPay ? '' : 'my-auto'}`}>
        <span className="mx-auto flex items-center justify-center w-16 h-16 rounded-surface bg-[var(--c-brand-soft)] text-[var(--c-brand)]">
          <Icon className="w-8 h-8" aria-hidden />
        </span>
        <h1 className="text-2xl sm:text-3xl text-[var(--c-text)]">{title}</h1>
        {lines.map((line) => (
          <p key={line} className="text-sm text-[var(--c-text-2)] leading-relaxed">
            {line}
          </p>
        ))}
        {reason !== 'suspended' && !canPay && <p className="text-sm text-[var(--c-text)]">لدفع الاشتراك يلزم التواصل مع مالك المتجر.</p>}
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
          <a
            href={whatsappLink(PLATFORM_WHATSAPP, reason === 'suspended' ? 'استفسار عن متجر موقوف على كوكو أوردرز' : 'استفسار عن اشتراك متجر على كوكو أوردرز')}
            target="_blank"
            rel="noreferrer"
            className={plainBtn}
          >
            <WhatsAppIcon className="w-4 h-4" />
            التواصل مع الإدارة على واتساب
          </a>
          <button type="button" onClick={onBack ?? (() => void logOut())} className={plainBtn}>
            {onBack ? <LogIn className="w-4 h-4" /> : <LogOut className="w-4 h-4" />}
            {onBack ? 'العودة إلى تسجيل الدخول' : 'تسجيل الخروج'}
          </button>
        </div>
      </section>
      {canPay && (
        <div className="w-full max-w-5xl">
          <SubscriptionSettings storePhone={user.phone} />
        </div>
      )}
    </main>
  );
}
