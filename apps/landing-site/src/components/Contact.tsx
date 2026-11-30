// Contact section: WhatsApp, email, Facebook, address, and operating hours.
import type { ReactNode } from "react";
import { Clock, Mail, MapPin } from "lucide-react";
import { SiFacebook, SiWhatsapp } from "react-icons/si";
import { LINKS } from "../content";

function ContactCard({
  href,
  icon,
  title,
  text,
  value,
  external,
}: {
  href?: string;
  icon: ReactNode;
  title: string;
  text: string;
  value: string;
  external?: boolean;
}) {
  const content = (
    <>
      <div className="w-14 h-14 shrink-0 bg-brand-soft flex items-center justify-center">{icon}</div>
      <div className="space-y-1.5 min-w-0">
        <h3 className="text-xl text-[#333333]">{title}</h3>
        <p className="text-[#555555] leading-relaxed text-sm">{text}</p>
        <p className="text-brand-dark break-all font-sans" dir="ltr">{value}</p>
      </div>
    </>
  );

  if (href) {
    return (
      <a
        href={href}
        target={external ? "_blank" : undefined}
        rel={external ? "noreferrer" : undefined}
        className="bg-white border border-[#C8C8C8] shadow-sm p-8 flex items-start gap-5 hover:border-brand transition-colors text-right"
      >
        {content}
      </a>
    );
  }

  return (
    <div className="bg-white border border-[#C8C8C8] shadow-sm p-8 flex items-start gap-5 text-right">
      {content}
    </div>
  );
}

export function Contact() {
  return (
    <section id="contact" className="py-24 bg-[#F4FBF7] border-t border-[#C8C8C8]">
      <div className="page-wrap">
        <div className="text-center mb-14">
          <h2 className="text-4xl md:text-5xl mb-4 text-[#333333]">تواصل معنا</h2>
          <p className="text-[#555555] text-lg">
            فريق الدعم الفني وخدمة العملاء في خدمتك لأي استفسار حول المنصة أو الاشتراكات وبوابات الدفع.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-6">
          <ContactCard
            href={LINKS.whatsapp}
            external
            icon={<SiWhatsapp size={26} className="text-[#25D366]" />}
            title="واتساب"
            text="أسرع وسيلة للمحادثة المباشرة والرد السريع."
            value={LINKS.phone}
          />
          <ContactCard
            href={`mailto:${LINKS.email}`}
            icon={<Mail size={26} className="text-brand" />}
            title="البريد الإلكتروني"
            text="للمراسلات الرسمية والاستفسارات والتعاقدات."
            value={LINKS.email}
          />
          <ContactCard
            href={LINKS.facebook}
            external
            icon={<SiFacebook size={26} className="text-[#1877F2]" />}
            title="فيسبوك"
            text="تابع آخر أخبار المنصة وتواصل معنا برسالة."
            value="facebook.com/CocoOrders"
          />
          <ContactCard
            icon={<MapPin size={26} className="text-brand" />}
            title="مقر النشاط"
            text="جمهورية مصر العربية."
            value="القاهرة، مصر"
          />
          <ContactCard
            icon={<Clock size={26} className="text-brand" />}
            title="أوقات العمل"
            text="السبت إلى الخميس: 9:00 ص - 6:00 م."
            value="دعم فني 24/7"
          />
        </div>
      </div>
    </section>
  );
}
