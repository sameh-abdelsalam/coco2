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
  UsersRound,
} from "lucide-react"

import { can, currentUser as sessionUser, signOut, useSession } from "@/lib/api/session"
import { notify } from "@/lib/notify"
import { isApiMode } from "@/lib/api/client"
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

/** Shown with sample data, where there are no accounts. */
const SAMPLE_USER = { name: "طارق عبد الرحمن" }

/** Ends the session; the sign-in screen opens in its place (AuthGate). */
const logout = () => {
  signOut()
  notify.success("تم تسجيل الخروج")
}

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
      { id: "team", title: "إدارة الفريق", url: "/team", icon: UsersRound },
      { id: "settings", title: "الإعدادات", url: "/settings", icon: Settings },
    ],
  },
]

interface AppSidebarProps extends React.ComponentProps<typeof Sidebar> {
  activeId?: string;
  onNavigateTab?: (tab: string) => void;
}

/**
 * Pages a team member sees: only those they have a permission for (owner, 2026-11-26). The team
 * page is the owner's. The API refuses the rest anyway; hiding them keeps the menu clear.
 */
const PAGE_PERMISSIONS: Record<string, string[] | "owner"> = {
  orders: ["orders.view"],
  "abandoned-carts": ["carts.view"],
  returns: ["returns.view", "returns.manage"],
  damaged: ["returns.view", "returns.manage"],
  products: ["catalog.view", "catalog.manage"],
  categories: ["catalog.view", "catalog.manage"],
  customers: ["customers.view", "customers.manage"],
  discounts: ["discounts.manage"],
  payments: ["settings.manage"],
  shipping: ["settings.manage"],
  collections: ["money.collections"],
  team: "owner",
}

const allowed = (id: string) => {
  const need = PAGE_PERMISSIONS[id]
  if (!need) return true
  if (need === "owner") return !isApiMode || sessionUser()?.role === "owner"
  return need.some((p) => can(p))
}

export function AppSidebar({ activeId = "home", onNavigateTab, ...props }: AppSidebarProps) {
  useSession() // the menu follows the signed-in member's permissions
  const sections = navSections
    .map((s) => ({ ...s, items: s.items.filter((i) => allowed(i.id)) }))
    .filter((s) => s.items.length > 0)
  const handleSelect = (id: string) => {
    onNavigateTab?.(id)
  }

  return (
    <Sidebar collapsible="icon" side="right" className="border-l border-slate-200 bg-white" {...props}>
      <SidebarHeader className="h-16 border-b border-slate-200 px-3 flex justify-center bg-white group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:items-center">
        <PlatformBrand />
      </SidebarHeader>
      <SidebarContent className="bg-white px-2 py-2 group-data-[collapsible=icon]:px-0">
        <NavMain sections={sections} activeId={activeId} onSelect={handleSelect} />
      </SidebarContent>
      <SidebarFooter className="border-t border-slate-100 p-3 bg-white group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:items-center">
        <NavUser user={isApiMode ? (sessionUser() ?? SAMPLE_USER) : SAMPLE_USER} onLogout={isApiMode ? logout : undefined} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
