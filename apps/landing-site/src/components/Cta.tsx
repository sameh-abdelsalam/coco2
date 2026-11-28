import { ArrowLeft } from "lucide-react";
import { LINKS } from "../content";
import { BrandName } from "./BrandName";

export function Cta() {
  return (
    <section className="py-32 text-center bg-[#F4FBF7] border-t border-[#C8C8C8]">
      <div className="page-wrap">
        <h2 className="text-4xl md:text-5xl mb-6 text-[#333333]">ابدأ متجرك على <BrandName /></h2>
        <p className="text-[#555555] mb-10 text-lg max-w-2xl mx-auto leading-relaxed">
          أنشئ حسابك، وأضف منتجاتك، واستقبل أول طلب على رابط متجرك.
        </p>
        <a
          href={LINKS.signup}
          className="bg-brand text-white px-10 py-5 text-lg hover:bg-brand-dark transition-colors inline-flex items-center gap-3"
        >
          افتح متجرك الآن <ArrowLeft size={22} />
        </a>
      </div>
    </section>
  );
}
