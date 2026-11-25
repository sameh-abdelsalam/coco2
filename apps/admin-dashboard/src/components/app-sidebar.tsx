import * as React from "react"
import {
  LayoutDashboard,
  ShoppingBag,
  ShoppingCart,
  Package,
  LayoutGrid,
  Users,
  TicketPercent,
  CreditCard,
  Truck,
  Undo2,
  PackageX,
  HandCoins,
  Settings,
} from "lucide-react"

import { NavMain, type NavSection } from "@/components/nav-main"
import { NavUser } from "@/components/nav-user"
import { PlatformBrand } from "@/components/platform-brand"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from "@/components/ui/sidebar"

const currentUser = { name: "طارق عبد الرحمن" }

const navSections: NavSection[] = [
  {
    label: "الرئيسية",
    items: [
      { id: "home", title: "الصفحة الرئيسية", url: "/", icon: LayoutDashboard },
    ],
  },
  {
    label: "المبيعات",
    items: [
      { id: "orders", title: "إدارة الطلبات", url: "/orders", icon: ShoppingBag },
      { id: "abandoned-carts", title: "السلات المتروكة", url: "/abandoned-carts", icon: ShoppingCart },
      { id: "returns", title: "إدارة المرتجعات", url: "/returns", icon: Undo2 },
      { id: "damaged", title: "إدارة التوالف", url: "/damaged", icon: PackageX },
    ],
  },
  {
    label: "الكتالوج",
    items: [
      { id: "products", title: "إدارة المنتجات", url: "/products", icon: Package },
      { id: "categories", title: "إدارة الفئات", url: "/categories", icon: LayoutGrid },
    ],
  },
  {
    label: "العملاء والتسويق",
    items: [
      { id: "customers", title: "إدارة العملاء", url: "/customers", icon: Users },
      { id: "discounts", title: "أكواد الخصم", url: "/discounts", icon: TicketPercent },
    ],
  },
  {
    label: "الدفع والشحن",
    items: [
      { id: "payments", title: "إدارة الدفع", url: "/payments", icon: CreditCard },
      { id: "shipping", title: "إدارة الشحن", url: "/shipping", icon: Truck },
      { id: "collections", title: "إدارة التحصيلات", url: "/collections", icon: HandCoins },
    ],
  },
  {
    label: "الإعدادات",
    items: [
      { id: "settings", title: "الإعدادات", url: "/settings", icon: Settings },
    ],
  },
]

interface AppSidebarProps extends React.ComponentProps<typeof Sidebar> {
  activeId?: string;
  onNavigateTab?: (tab: string) => void;
}

export function AppSidebar({ activeId = "home", onNavigateTab, ...props }: AppSidebarProps) {
  const handleSelect = (id: string) => {
    onNavigateTab?.(id)
  }

  return (
    <Sidebar collapsible="icon" side="right" className="border-l border-slate-200 bg-white" {...props}>
      <SidebarHeader className="h-16 border-b border-slate-200 px-3 flex justify-center bg-white group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:items-center">
        <PlatformBrand />
      </SidebarHeader>
      <SidebarContent className="bg-white px-2 py-2 group-data-[collapsible=icon]:px-0">
        <NavMain sections={navSections} activeId={activeId} onSelect={handleSelect} />
      </SidebarContent>
      <SidebarFooter className="border-t border-slate-100 p-3 bg-white group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:items-center">
        <NavUser user={currentUser} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
