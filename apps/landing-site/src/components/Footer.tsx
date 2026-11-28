import { Link } from "react-router-dom";
import { Mail } from "lucide-react";
import { SiWhatsapp } from "react-icons/si";
import { LINKS } from "../content";
import { BrandName } from "./BrandName";
import { Logo } from "./Logo";

export function Footer() {
  return (
    <footer className="bg-[#1F2A24] text-white pt-20 pb-10 text-right">
      <div className="page-wrap border-b border-white/10 pb-14 mb-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-12">
        <div className="lg:col-span-2">
          <div className="mb-6">
            <Logo light />
          </div>
          <p className="text-white/75 leading-relaxed max-w-sm mb-8">
            منصة للتجار في مصر تجمع المتجر الإلكتروني وإدارة الطلبات والتأكيد والتحويلات والشحن والمرتجعات في مكان واحد.
          </p>
          <div className="flex items-center gap-4">
            <a
              href={LINKS.whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              className="w-10 h-10 bg-white/10 flex items-center justify-center hover:bg-white/20 transition-colors"
              title="واتساب"
            >
              <SiWhatsapp size={18} className="text-[#25D366]" />
            </a>
            <a
              href={`mailto:${LINKS.email}`}
              className="w-10 h-10 bg-white/10 flex items-center justify-center hover:bg-white/20 transition-colors"
              title="البريد الإلكتروني"
            >
              <Mail size={18} />
            </a>
          </div>
        </div>

        <div>
          <h4 className="text-lg mb-6">المنصة</h4>
          <ul className="space-y-4 text-white/75">
            <li><a href="/#features" className="hover:text-white transition-colors">المميزات</a></li>
            <li><a href="/#plans" className="hover:text-white transition-colors">الخطط والأسعار</a></li>
            <li><a href="/#faq" className="hover:text-white transition-colors">الأسئلة الشائعة</a></li>
          </ul>
        </div>

        <div>
          <h4 className="text-lg mb-6">الحساب</h4>
          <ul className="space-y-4 text-white/75">
            <li><a href={LINKS.signup} className="hover:text-white transition-colors">افتح متجرك</a></li>
            <li><a href={LINKS.login} className="hover:text-white transition-colors">تسجيل الدخول</a></li>
            <li><Link to="/privacy" className="hover:text-white transition-colors">سياسة الخصوصية</Link></li>
          </ul>
        </div>
      </div>

      <div className="page-wrap flex flex-col md:flex-row items-center justify-between gap-4 text-sm text-white/60">
        <p>© {new Date().getFullYear()} <BrandName light />. جميع الحقوق محفوظة.</p>
        <p dir="ltr">{LINKS.site}</p>
      </div>
    </footer>
  );
}
