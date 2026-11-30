// Header tabs and which one is current: policy pages have their own tabs; on the landing page the
// current tab follows the section in view while scrolling.
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";

export type NavTab = { id: string; label: string; href: string };

export const NAV_TABS: NavTab[] = [
  { id: "home", label: "الرئيسية", href: "/" },
  { id: "features", label: "المميزات", href: "/#features" },
  { id: "plans", label: "الخطط والأسعار", href: "/#plans" },
  { id: "faq", label: "الأسئلة الشائعة", href: "/#faq" },
  { id: "contact", label: "تواصل معنا", href: "/#contact" },
  { id: "terms", label: "الشروط والأحكام", href: "/terms" },
  { id: "privacy", label: "سياسة الخصوصية", href: "/privacy" },
];

const SECTION_IDS = ["features", "plans", "faq", "contact"];
// How far below the top of the window a section must reach to count as the one in view (header height).
const HEADER_OFFSET = 140;

export function useActiveTab(): string {
  const { pathname } = useLocation();
  const [section, setSection] = useState("home");

  useEffect(() => {
    if (pathname === "/privacy" || pathname === "/terms" || pathname === "/refund") return;
    const onScroll = () => {
      let current = "home";
      for (const id of SECTION_IDS) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= HEADER_OFFSET) current = id;
      }
      setSection(current);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [pathname]);

  if (pathname === "/privacy") return "privacy";
  if (pathname === "/terms") return "terms";
  if (pathname === "/refund") return "refund";
  return section;
}
