import { Link } from 'react-router-dom';
import { Mail, MapPin, Phone } from 'lucide-react';
import { SiFacebook, SiWhatsapp } from 'react-icons/si';
import { LINKS } from '../content';
import { BrandName } from './BrandName';
import { Logo } from './Logo';
import { PaymentBadgesRow } from './PaymentBadges';

export function Footer() {
  return (
    <footer className="bg-[#1F2A24] text-white pt-20 pb-10 text-right">
      <div className="page-wrap border-b border-white/10 pb-14 mb-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10">
        <div className="lg:col-span-2">
          <div className="mb-6">
            <Logo light />
          </div>
          <p className="text-white/75 leading-relaxed max-w-sm mb-6 text-sm">
            منصة للتجار في مصر تجمع المتجر الإلكتروني وإدارة الطلبات والتأكيد والتحويلات والشحن والمرتجعات في مكان واحد.
          </p>
          <div className="space-y-2 text-xs text-white/70 mb-6">
            <p className="flex items-center gap-2">
              <MapPin size={14} className="text-brand shrink-0" />
              <span>جمهورية مصر العربية، القاهرة</span>
            </p>
            <p className="flex items-center gap-2">
              <Phone size={14} className="text-brand shrink-0" />
              <span dir="ltr">{LINKS.phone}</span>
            </p>
            <p className="flex items-center gap-2">
              <Mail size={14} className="text-brand shrink-0" />
              <span dir="ltr">{LINKS.email}</span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            <a
              href={LINKS.whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              className="w-9 h-9 bg-white/10 flex items-center justify-center hover:bg-white/20 transition-colors"
              title="واتساب"
            >
              <SiWhatsapp size={16} className="text-[#25D366]" />
            </a>
            <a
              href={LINKS.facebook}
              target="_blank"
              rel="noopener noreferrer"
              className="w-9 h-9 bg-white/10 flex items-center justify-center hover:bg-white/20 transition-colors"
              title="فيسبوك"
            >
              <SiFacebook size={16} className="text-white" />
            </a>
            <a href={`mailto:${LINKS.email}`} className="w-9 h-9 bg-white/10 flex items-center justify-center hover:bg-white/20 transition-colors" title="البريد الإلكتروني">
              <Mail size={16} />
            </a>
          </div>
        </div>

        <div>
          <h4 className="text-base mb-5 text-white">المنصة</h4>
          <ul className="space-y-3 text-sm text-white/75">
            <li>
              <Link to="/#features" className="hover:text-white transition-colors">
                المميزات
              </Link>
            </li>
            <li>
              <Link to="/#plans" className="hover:text-white transition-colors">
                الخطط والأسعار
              </Link>
            </li>
            <li>
              <Link to="/#faq" className="hover:text-white transition-colors">
                الأسئلة الشائعة
              </Link>
            </li>
            <li>
              <Link to="/#contact" className="hover:text-white transition-colors">
                تواصل معنا
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="text-base mb-5 text-white">الحساب</h4>
          <ul className="space-y-3 text-sm text-white/75">
            <li>
              <a href={LINKS.signup} className="hover:text-white transition-colors">
                افتح متجرك
              </a>
            </li>
            <li>
              <a href={LINKS.login} className="hover:text-white transition-colors">
                تسجيل الدخول
              </a>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="text-base mb-5 text-white">السياسات والضوابط</h4>
          <ul className="space-y-3 text-sm text-white/75">
            <li>
              <Link to="/terms" className="hover:text-white transition-colors">
                الشروط والأحكام
              </Link>
            </li>
            <li>
              <Link to="/privacy" className="hover:text-white transition-colors">
                سياسة الخصوصية
              </Link>
            </li>
            <li>
              <Link to="/refund" className="hover:text-white transition-colors">
                سياسة الاسترجاع والإلغاء
              </Link>
            </li>
            <li>
              <Link to="/data-deletion" className="hover:text-white transition-colors">
                حذف البيانات
              </Link>
            </li>
          </ul>
        </div>
      </div>

      {/* Payment methods row */}
      <div className="page-wrap border-b border-white/10 pb-8 mb-8">
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          <p className="text-xs text-white/60">طرق الدفع الإلكتروني المعتمدة عبر بوابة إيزي كاش:</p>
          <PaymentBadgesRow light />
        </div>
      </div>

      <div className="page-wrap flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-white/60">
        <p>
          © {new Date().getFullYear()} <BrandName light />. جميع الحقوق محفوظة. منصة تابعة لشركة العرفه للتوريدات العمومية ش م م.
        </p>
        <p dir="ltr">{LINKS.site}</p>
      </div>
    </footer>
  );
}
