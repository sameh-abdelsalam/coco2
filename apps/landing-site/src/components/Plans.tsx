import { ArrowLeft } from "lucide-react";
import { SiWhatsapp } from "react-icons/si";
import { LINKS } from "../content";

// Plans and prices are not decided yet; the section says so and invites the merchant to start now.
export function Plans() {
  return (
    <section id="plans" className="py-32 bg-[#F4FBF7] border-t border-[#C8C8C8]">
      <div className="page-wrap">
        <div className="max-w-5xl mx-auto bg-white border border-[#C8C8C8] shadow-sm p-10 md:p-14 text-center">
          <h2 className="text-3xl md:text-4xl mb-6 text-[#333333]">
            الخطط <span className="text-brand">والأسعار</span>
          </h2>
          <p className="text-[#555555] text-lg leading-relaxed mb-10">
            تُعلن الخطط والأسعار قريبًا. يمكنك فتح متجرك الآن وتجربة المنصة.
          </p>
          <div className="flex flex-wrap justify-center gap-4">
            <a href={LINKS.signup} className="bg-brand text-white px-8 py-4 hover:bg-brand-dark transition-colors flex items-center gap-2">
              افتح متجرك الآن <ArrowLeft className="w-5 h-5" />
            </a>
            <a
              href={LINKS.whatsapp}
              target="_blank"
              rel="noreferrer"
              className="bg-white border border-[#A8A8A8] text-[#333333] px-8 py-4 hover:border-brand transition-colors flex items-center gap-2"
            >
              <SiWhatsapp className="w-5 h-5 text-[#25D366]" /> اسأل عن الخطط
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
