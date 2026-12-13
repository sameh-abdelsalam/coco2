// Contact section: WhatsApp, email, Facebook, each as an icon and a name only (owner, 2026-12-13).
import type { ReactNode } from 'react';
import { Mail } from 'lucide-react';
import { SiFacebook, SiWhatsapp } from 'react-icons/si';
import { LINKS } from '../content';
import { kashida, kashidaParts } from '../kashida';
import { useLang } from '../i18n';

function ContactCard({ href, icon, title, external }: { href: string; icon: ReactNode; title: string; external?: boolean }) {
  const cls = 'bg-white border border-[#C8C8C8] shadow-sm px-1 py-4 sm:p-6 flex flex-col items-center gap-3 text-center';
  const content = (
    <>
      <div className="w-12 h-12 sm:w-14 sm:h-14 bg-brand-soft flex items-center justify-center">{icon}</div>
      <h3 className="text-sm sm:text-lg text-[#333333]">{title}</h3>
    </>
  );
  return (
    <a href={href} target={external ? '_blank' : undefined} rel={external ? 'noreferrer' : undefined} className={`${cls} hover:border-brand transition-colors`}>
      {content}
    </a>
  );
}

export function Contact() {
  const { t } = useLang();
  return (
    <section id="contact" className="py-14 sm:py-24 bg-[#F4FBF7] border-t border-[#C8C8C8]">
      <div className="page-wrap">
        <div className="text-center mb-8 sm:mb-14">
          <h2 className="section-title text-4xl md:text-5xl mb-4 text-[#333333]">{kashida(t({ ar: 'تواصل معنا', en: 'Contact us' }))}</h2>
          <p className="text-[#555555] text-lg">
            {kashidaParts(
              t({
                ar: 'فريقنا جاهز يساعدك في أي سؤال عن المنصة أو الاشتراك أو الدفع',
                en: 'Support and customer service are here for any question about the platform, subscriptions or payment gateways',
              }),
            )}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:gap-6">
          <ContactCard href={LINKS.whatsapp} external icon={<SiWhatsapp size={26} className="text-[#25D366]" />} title={t({ ar: 'واتساب', en: 'WhatsApp' })} />
          <ContactCard href={`mailto:${LINKS.email}`} icon={<Mail size={26} className="text-brand" />} title={t({ ar: 'البريد الإلكتروني', en: 'Email' })} />
          <ContactCard href={LINKS.facebook} external icon={<SiFacebook size={26} className="text-[#1877F2]" />} title={t({ ar: 'فيسبوك', en: 'Facebook' })} />
        </div>
      </div>
    </section>
  );
}
