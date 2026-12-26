package events

import "strings"

// need is the team permission an event family needs; a family not listed is the owner's only,
// so a new area is never shown to every member by accident.
var need = map[string]string{
	"order": "orders.view", "orders": "orders.view", "quote": "orders.view",
	"refused-checkouts": "orders.view",
	"inbox":             "inbox.reply", "conversations": "inbox.reply",
	"customers": "customers.view",
	"products":  "catalog.view", "categories": "catalog.view", "inventory": "catalog.view", "damaged": "catalog.view", "old-links": "catalog.view",
	"discounts": "discounts.manage",
	"returns":   "returns.view",
	"carts":     "carts.view",
	"ads":       "ads.manage", "meta": "ads.manage",
	"reports":  "reports.view",
	"settings": "settings.manage", "theme": "settings.manage", "pages": "settings.manage", "domain": "settings.manage",
	"collections": "money.collections", "transfers": "money.transfers",
	// Routes no rule opens to members (auth.RequiredPermissions): their areas are the owner's too.
	"subscription": OwnerOnly, "design-requests": OwnerOnly, "team": OwnerOnly, "employees": OwnerOnly, "managers": OwnerOnly,
	"webhooks": OwnerOnly, "ai-tools": OwnerOnly, "store-connection": OwnerOnly, "whatsapp": OwnerOnly, "carriers": OwnerOnly,
	"wa-log": OwnerOnly, "pay-devices": OwnerOnly,
	"stock": "catalog.view", "carrier-shipments": "orders.view", "integrations": "settings.manage",
}

// openFamilies every signed-in member sees: the store's own status (its stream ends on it),
// the bell's recount, and the attention list every screen reads.
var openFamilies = map[string]bool{"store": true, "notifications": true, "attention": true, "reset": true, "hello": true}

// OwnerOnly is a permission no member holds: only the owner passes auth.Can with it.
const OwnerOnly = "owner"

// noticeNeed is the permission each notification kind needs (kinds in internal/notify): a
// notification names customers, orders and amounts, so a member sees only their own areas.
var noticeNeed = map[string]string{
	"store_order": "orders.view", "order_confirmed": "orders.view", "order_cancelled": "orders.view",
	"order_delivered": "orders.view", "order_returned": "orders.view", "order_failed": "orders.view",
	"order_paid": "orders.view", "transfer_unmatched": "money.transfers",
	"low_stock": "catalog.view", "out_of_stock": "catalog.view",
	"message": "inbox.reply",
	"channel": OwnerOnly, // «ربط القنوات» and the templates are the owner's
	"billing": OwnerOnly,
	"design":  OwnerOnly,
	// The shipping links, the pay phones, the store's address and its outside website are the owner's.
	"carrier_link": OwnerOnly, "pay_phone": OwnerOnly, "domain": OwnerOnly, "webhook": OwnerOnly,
	"carrier_short": "money.collections", "cart_recovered": "orders.view",
}

// NoticeNeed is the permission a notification kind needs; a kind not listed is the owner's.
func NoticeNeed(kind string) string {
	if p, ok := noticeNeed[kind]; ok {
		return p
	}
	return OwnerOnly
}

// NoticeKinds lists the notification kinds a member with can may see.
func NoticeKinds(can func(perm string) bool) []string {
	out := []string{}
	for k, p := range noticeNeed {
		if can(p) {
			out = append(out, k)
		}
	}
	return out
}

// Allowed says whether a member with can may see the event; body is its JSON.
func Allowed(event, body string, can func(perm string) bool) bool {
	family, _, _ := strings.Cut(event, ".")
	if family == "notification" {
		return can(NoticeNeed(field(body, "kind")))
	}
	if openFamilies[family] {
		return true
	}
	p, ok := need[family]
	return ok && can(p)
}

// field reads a string field of the event's data without decoding the rest.
func field(body, name string) string {
	_, rest, _ := strings.Cut(body, `"`+name+`":"`)
	v, _, _ := strings.Cut(rest, `"`)
	return v
}
