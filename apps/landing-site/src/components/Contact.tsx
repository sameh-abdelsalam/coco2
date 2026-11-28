// Contact section: WhatsApp and email, each a card that opens the channel directly.
import type { ReactNode } from "react";
import { Mail } from "lucide-react";
import { SiWhatsapp } from "react-icons/si";
import { LINKS } from "../content";

function ContactCard({ href, icon, title, text, value, external }: {
  href: string; icon: ReactNode; title: string; text: string; value: string; external?: boolean;
}) {
  return (
    <a
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noreferrer" : undefined}
      className="bg-white border border-[#C8C8C8] shadow-sm p-8 flex items-start gap-5 hover:border-brand transition-colors text-right"
    >
      <div className="w-14 h-14 shrink-0 bg-brand-soft flex items-center justify-center">{icon}</div>
      <div className="space-y-2 min-w-0">
        <h3 className="text-xl text-[#333333]">{title}</h3>
        <p className="text-[#555555] leading-relaxed">{text}</p>
        <p className="text-brand-dark break-all" dir="ltr">{value}</p>
      </div>
    </a>
  );
}

export function Contact() {
  return (
    <section id="contact" className="py-24 bg-[#F4FBF7] border-t border-[#C8C8C8]">
      <div className="page-wrap">
        <div className="text-center mb-14">
          <h2 className="text-4xl md:text-5xl mb-6 text-[#333333]">تواصل معنا</h2>
          <p className="text-[#555555] text-lg">لأي سؤال عن المنصة أو الخطط أو فتح متجرك.</p>
        </div>
        <div className="grid md:grid-cols-2 gap-6">
          <ContactCard
            href={LINKS.whatsapp}
            external
            icon={<SiWhatsapp size={28} className="text-[#25D366]" />}
            title="واتساب"
            text="أسرع طريقة للتواصل والرد على الأسئلة."
            value="+20 102 316 0657"
          />
          <ContactCard
            href={`mailto:${LINKS.email}`}
            icon={<Mail size={28} className="text-brand" />}
            title="البريد الإلكتروني"
            text="للطلبات الرسمية وطلبات البيانات والخصوصية."
            value={LINKS.email}
          />
        </div>
      </div>
    </section>
  );
}
