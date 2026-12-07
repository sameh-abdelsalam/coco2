package managerauth

// Action names one sensitive action. The list below is the only definition of what needs a
// manager's approval; the gate (gate.go) reads it, and the audit log stores the action name.
type Action string

const (
	ActionOrderDelete    Action = "order.delete"
	ActionOrderReopen    Action = "order.reopen"
	ActionOrderRefund    Action = "order.refund"
	ActionCustomerDelete Action = "customer.delete"
	ActionProductDelete  Action = "product.delete"
	ActionCategoryDelete Action = "category.delete"
	ActionDiscountDelete Action = "discount.delete"
	ActionReturnDelete   Action = "return.delete"
	ActionDamagedDelete  Action = "damaged.delete"
	ActionCartDelete     Action = "cart.delete"
	ActionWhatsAppUnlink Action = "whatsapp.unlink"
	// Adding, changing (rights or password) or removing a team member: owner-only routes, so the
	// code is asked of the owner too once an authenticator is linked (EvenOwner; owner 2026-12-07).
	ActionSecuritySettings Action = "settings.security"

	// Linking a new authenticator and unlinking one: once an app is linked they need its code,
	// even from the owner (EvenOwner), so a stolen owner session cannot swap or remove the app that
	// guards refunds and deletes (owner 2026-11-30, audit A35).
	ActionManagerEnable Action = "manager_auth.enable"
	ActionManagerReset  Action = "manager_auth.reset"
)

// Labels are the Arabic names the dashboard shows in the audit log.
var Labels = map[Action]string{
	ActionOrderDelete:      "حذف طلب",
	ActionOrderReopen:      "إعادة فتح طلب",
	ActionOrderRefund:      "رد المبلغ للعميل",
	ActionCustomerDelete:   "حذف عميل",
	ActionProductDelete:    "حذف منتج",
	ActionCategoryDelete:   "حذف تصنيف",
	ActionDiscountDelete:   "حذف كود خصم",
	ActionReturnDelete:     "حذف حالة مرتجع",
	ActionDamagedDelete:    "حذف قطعة تالفة",
	ActionCartDelete:       "حذف سلة متروكة",
	ActionWhatsAppUnlink:   "فصل رقم واتساب",
	ActionSecuritySettings: "تعديل الفريق أو صلاحياته",
	ActionManagerEnable:    "ربط تطبيق المصادقة",
	ActionManagerReset:     "إلغاء ربط تطبيق المصادقة",
}

// entityOf is the kind of record each action touches, for the audit log.
var entityOf = map[Action]string{
	ActionOrderDelete: "order", ActionOrderReopen: "order", ActionOrderRefund: "order",
	ActionCustomerDelete: "customer", ActionProductDelete: "product", ActionCategoryDelete: "category",
	ActionDiscountDelete: "discount", ActionReturnDelete: "return", ActionDamagedDelete: "damaged",
	ActionCartDelete: "cart", ActionWhatsAppUnlink: "whatsapp", ActionSecuritySettings: "team_member",
	ActionManagerEnable: "manager", ActionManagerReset: "manager",
}

// Gated reports whether a is one of the actions an employee needs approval for.
func Gated(a Action) bool {
	for _, p := range Protected {
		if p.Action == a {
			return true
		}
		for _, s := range p.Steps {
			if s == a {
				return true
			}
		}
	}
	return false
}

// Route is one protected endpoint, as mounted under /api/v1/admin.
type Route struct {
	Method  string
	Pattern string
	Action  Action
	// Steps, for the order step route: which {action} values are protected (the order steps
	// with NeedsPin in internal/orders/rules.go, mirrored from the dashboard's rules.ts).
	Steps map[string]Action
	// EvenOwner: the owner must give a code too once an authenticator is linked (a stolen owner
	// session alone cannot swap or remove it). With none linked yet the owner goes through.
	EvenOwner bool
}

// Protected is the one list of sensitive endpoints: every step with needsPin, every delete
// endpoint, team changes, and linking or unlinking an authenticator.
var Protected = []Route{
	{Method: "DELETE", Pattern: "/orders/{id}", Action: ActionOrderDelete},
	{Method: "POST", Pattern: "/orders/{id}/actions/{action}", Steps: map[string]Action{
		"reopen": ActionOrderReopen,
		"refund": ActionOrderRefund,
	}},
	{Method: "DELETE", Pattern: "/customers/{id}", Action: ActionCustomerDelete},
	{Method: "DELETE", Pattern: "/products/{id}", Action: ActionProductDelete},
	{Method: "DELETE", Pattern: "/categories/{id}", Action: ActionCategoryDelete},
	{Method: "POST", Pattern: "/categories/bulk-delete", Action: ActionCategoryDelete},
	{Method: "DELETE", Pattern: "/discounts/{id}", Action: ActionDiscountDelete},
	{Method: "DELETE", Pattern: "/returns/{id}", Action: ActionReturnDelete},
	{Method: "DELETE", Pattern: "/damaged/{id}", Action: ActionDamagedDelete},
	{Method: "DELETE", Pattern: "/carts/{id}", Action: ActionCartDelete},
	{Method: "POST", Pattern: "/carts/bulk-delete", Action: ActionCartDelete},
	{Method: "DELETE", Pattern: "/whatsapp/link", Action: ActionWhatsAppUnlink},
	{Method: "POST", Pattern: "/team/members", Action: ActionSecuritySettings, EvenOwner: true},
	{Method: "POST", Pattern: "/employees", Action: ActionSecuritySettings, EvenOwner: true},
	{Method: "PUT", Pattern: "/team/members/{id}", Action: ActionSecuritySettings, EvenOwner: true},
	{Method: "PUT", Pattern: "/team/members/{id}/password", Action: ActionSecuritySettings, EvenOwner: true},
	{Method: "DELETE", Pattern: "/team/members/{id}", Action: ActionSecuritySettings, EvenOwner: true},
	{Method: "POST", Pattern: "/manager-auth/setup", Action: ActionManagerEnable, EvenOwner: true},
	// The gate's own pattern: the {id} it captures is the audit line's entity id.
	{Method: "DELETE", Pattern: "/manager-auth/managers/{id}", Action: ActionManagerReset, EvenOwner: true},
}
