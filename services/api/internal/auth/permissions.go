package auth

import (
	"context"
	"errors"
	"net/http"
	"regexp"
	"slices"
	"strings"

	"github.com/google/uuid"

	"coco/services/api/internal/platform/httpx"
)

// Team permissions (owner, 2026-11-26): the store owner can do everything; each team member does
// only what the owner allowed. Every admin route needs one permission (or one of several), checked
// here for every request, so a hidden button is never the only protection. Deletes, refunds and
// reopening a closed order also need the authenticator code (managerauth).

// Permission is one thing a team member may do. The list is the one source: the dashboard reads it
// from GET /admin/team/permissions to draw the switches.
type Permission struct {
	Key   string `json:"key"`
	Group string `json:"group"`
	Label string `json:"label"`
	Hint  string `json:"hint"`
}

var Permissions = []Permission{
	{"orders.view", "الطلبات", "عرض الطلبات", "يرى قائمة الطلبات وتفاصيل كل طلب وسجله."},
	{"orders.edit", "الطلبات", "إنشاء الطلبات وتعديلها", "يضيف طلبًا جديدًا ويعدّل بيانات الطلب قبل شحنه."},
	{"orders.confirm", "الطلبات", "تأكيد الطلبات وإلغاؤها", "يؤكد الطلب أو يلغيه، ويرسل رسالة التأكيد عبر واتساب."},
	{"orders.fulfil", "الطلبات", "التجهيز والشحن والتسليم", "ينقل الطلب إلى التجهيز ثم الشحن والتسليم، ويسجل الرفض والفقد."},
	{"money.transfers", "المبالغ", "تأكيد التحويلات يدويًا", "يؤكد تحويلًا وصل دون CoCo Pay، ويذكّر العميل بالدفع."},
	{"money.collections", "المبالغ", "التحصيل والتوريد", "يسجل ما ورّدته شركات الشحن والمناديب."},
	{"returns.view", "المرتجعات والتالف", "عرض المرتجعات والتالف", "يرى حالات الرفض والمرتجع والاستبدال والبضاعة التالفة."},
	{"returns.manage", "المرتجعات والتالف", "تسجيل المرتجعات واستلامها", "يسجل الحالات ويستلم القطع المرتجعة ويسجل التالف."},
	{"catalog.view", "المنتجات", "عرض المنتجات والأقسام", "يرى المنتجات والأقسام والمخزون."},
	{"catalog.manage", "المنتجات", "إضافة المنتجات وتعديلها", "يضيف المنتجات والأقسام ويعدلها ويغير المخزون."},
	{"customers.view", "العملاء", "عرض العملاء", "يرى ملفات العملاء وطلباتهم."},
	{"customers.manage", "العملاء", "إضافة العملاء وتعديلهم", "يضيف عميلًا ويعدّل بياناته."},
	{"discounts.manage", "التسويق", "أكواد الخصم", "يرى أكواد الخصم ويضيفها ويعدلها."},
	{"carts.view", "التسويق", "السلات المتروكة", "يرى السلات المتروكة ويحذفها."},
	{"ads.manage", "التسويق", "الإعلانات والتتبع", "يرى أداء الحملات وسجل الأحداث، ويسجّل صرف الإعلانات، وينشئ روابط الحملات ويحذفها."},
	{"reports.view", "التقارير", "عرض التقارير والأرقام", "يرى أرقام الصفحة الرئيسية والتقارير: الطلبات والمبالغ ونسبة الاستلام وشركات الشحن."},
	{"inbox.reply", "الرسائل", "الرسائل والرد عليها", "يرى رسائل واتساب وماسنجر وإنستجرام ويرد على العملاء."},
	{"settings.manage", "الإعدادات", "الإعدادات وطرق الدفع والشحن", "يغيّر إعدادات المتجر ويثبّت طرق الدفع والشحن ويضبطها."},
}

// DefaultMemberPermissions is what a new team member starts with (the owner changes it).
var DefaultMemberPermissions = []string{"orders.view", "orders.edit", "orders.confirm", "orders.fulfil", "catalog.view", "customers.view"}

// ValidPermissions keeps only known keys, once each.
func ValidPermissions(keys []string) []string {
	out := []string{}
	for _, p := range Permissions {
		if slices.Contains(keys, p.Key) {
			out = append(out, p.Key)
		}
	}
	return out
}

// rule says which permission a route needs; any of Any is enough. An empty Any means every
// signed-in member may use it (openRule).
type rule struct {
	method string
	path   *regexp.Regexp
	any    []string
}

func ruleOf(method, pattern string, any ...string) rule {
	return rule{method, regexp.MustCompile("^/api/v1/admin" + pattern + "$"), any}
}

const idSeg = `/[^/]+`

// rules: the first match wins. Reading what the create-order page needs (products, customers,
// discount codes) is allowed with orders.edit too. A route not listed is closed to every member
// (audit A10): a new admin route stays the owner's until it gets a rule here. Owner-only routes
// are also guarded where they are registered.
func openRule(method, pattern string) rule { return ruleOf(method, pattern, []string{}...) }

var rules = []rule{
	// Open to every signed-in member: what every dashboard screen reads, and the member's own things.
	openRule("GET", "/settings"),
	openRule("GET", "/theme"),
	openRule("GET", "/themes/spec"),
	openRule("POST", "/theme/check"),
	openRule("GET", "/attention"),
	openRule("GET", "/notifications"),
	openRule("POST", "/notifications/read"),
	openRule("GET", "/integrations"),
	openRule("GET", "/import-templates"),
	openRule("PUT", "/import-templates"),
	openRule("GET", "/pay-devices"),
	openRule("POST", "/pay-devices"),
	// The phone's own setup, health and receipts (device key only, checked in paydevices/me.go).
	openRule("GET", "/pay-devices/me/(setup|receipts)"),
	openRule("PUT", "/pay-devices/me/(setup|health)"),
	openRule("DELETE", "/pay-devices/me"),
	openRule("GET", "/manager-auth(/.*)?"),
	openRule("POST", "/manager-auth(/.*)?"),
	openRule("DELETE", "/manager-auth(/.*)?"),
	ruleOf("GET", "/orders"+idSeg+"/pay-link", "orders.view"),
	ruleOf("GET", "/orders", "orders.view"),
	ruleOf("GET", "/orders/refused", "orders.view"),
	ruleOf("GET", "/orders"+idSeg, "orders.view"),
	ruleOf("POST", "/orders", "orders.edit"),
	ruleOf("POST", "/orders/quote", "orders.edit"), // the create page asks the server for the order's money
	ruleOf("PUT", "/orders"+idSeg, "orders.edit"),
	ruleOf("DELETE", "/orders"+idSeg, "orders.edit"),
	ruleOf("POST", "/orders"+idSeg+"/resend", "orders.edit", "orders.fulfil"), // the end of the lost step (orders.fulfil)
	ruleOf("POST", "/orders"+idSeg+"/refusal-disputed", "returns.manage"),     // who records a refusal corrects it
	ruleOf("POST", "/orders/bulk/ship", "orders.fulfil"),
	ruleOf("POST", "/carriers/[^/]+/shipments(/.*)?", "orders.fulfil"),
	ruleOf("GET", "/carriers/[^/]+/shipments(/.*)?", "orders.fulfil", "orders.view"),
	ruleOf("GET", "/carrier-shipments", "orders.view"),
	ruleOf("POST", "/orders/bulk/status", "orders.confirm", "orders.fulfil"), // the step is checked in the handler (StepPermission)
	ruleOf("POST", "/orders"+idSeg+"/transfer-reference", "money.transfers"),
	ruleOf("GET", "/transfers/incoming", "orders.view", "money.transfers"),
	ruleOf("POST", "/transfers/incoming", "money.transfers"),
	ruleOf("GET", "/categories", "catalog.view", "catalog.manage", "orders.edit"),
	ruleOf("GET", "/products", "catalog.view", "catalog.manage", "orders.edit"),
	ruleOf("GET", "/products"+idSeg, "catalog.view", "catalog.manage", "orders.edit"),
	ruleOf("POST", "/(categories|products)(/.*)?", "catalog.manage"),
	ruleOf("PUT", "/(categories|products)(/.*)?", "catalog.manage"),
	ruleOf("DELETE", "/(categories|products)(/.*)?", "catalog.manage"),
	ruleOf("POST", "/uploads/images", "catalog.manage", "settings.manage"),           // product, category and logo images
	ruleOf("POST", "/uploads/fetch", "catalog.manage"),                               // pictures of an imported product
	ruleOf("POST", "/store-import", "catalog.manage"),                                // products of the previous store, by its link
	ruleOf("GET", "/old-links", "catalog.view", "catalog.manage", "settings.manage"), // addresses of the store's previous website
	ruleOf("PUT", "/old-links", "catalog.manage", "settings.manage"),
	ruleOf("DELETE", "/old-links"+idSeg, "catalog.manage", "settings.manage"),
	ruleOf("GET", "/customers(/.*)?", "customers.view", "customers.manage", "orders.view"),
	ruleOf("POST", "/customers(/.*)?", "customers.manage"),
	ruleOf("PUT", "/customers(/.*)?", "customers.manage"),
	ruleOf("DELETE", "/customers(/.*)?", "customers.manage"),
	ruleOf("GET", "/discounts(/.*)?", "discounts.manage", "orders.edit"),
	ruleOf("POST", "/discounts(/.*)?", "discounts.manage"),
	ruleOf("PUT", "/discounts(/.*)?", "discounts.manage"),
	ruleOf("DELETE", "/discounts(/.*)?", "discounts.manage"),
	ruleOf("GET", "/integrations"+idSeg+"/account", "settings.manage", "money.collections"),
	ruleOf("POST", "/integrations"+idSeg+"/account", "settings.manage", "money.collections"),
	ruleOf("POST", "/integrations(/.*)?", "settings.manage"),
	ruleOf("PUT", "/integrations(/.*)?", "settings.manage"),
	ruleOf("DELETE", "/integrations(/.*)?", "settings.manage"),
	ruleOf("GET", "/reports(/.*)?", "reports.view"),
	ruleOf("GET", "/stock(/.*)?", "catalog.view", "catalog.manage"),
	ruleOf("GET", "/collections(/.*)?", "money.collections"),
	ruleOf("POST", "/collections(/.*)?", "money.collections"),
	ruleOf("GET", "/(returns|damaged)(/.*)?", "returns.view", "returns.manage"),
	ruleOf("POST", "/(returns|damaged)(/.*)?", "returns.manage"),
	ruleOf("PUT", "/(returns|damaged)(/.*)?", "returns.manage"),
	ruleOf("DELETE", "/(returns|damaged)(/.*)?", "returns.manage"),
	ruleOf("GET", "/carts(/.*)?", "carts.view"),
	ruleOf("GET", "/ads(/.*)?", "ads.manage"), // the owner gives it to whom they choose (owner, 2026-11-30)
	ruleOf("POST", "/ads(/.*)?", "ads.manage"),
	ruleOf("PUT", "/ads(/.*)?", "ads.manage"),
	ruleOf("DELETE", "/ads(/.*)?", "ads.manage"),
	ruleOf("POST", "/carts(/.*)?", "carts.view"),
	ruleOf("DELETE", "/carts(/.*)?", "carts.view"),
	ruleOf("GET", "/conversations(/.*)?", "inbox.reply"),
	ruleOf("POST", "/conversations(/.*)?", "inbox.reply"),
}

// StepPermission is the permission an order step needs (POST /orders/{id}/actions/{action} and
// the bulk status change).
func StepPermission(action string) string {
	switch action {
	case "confirm", "cancel", "send_confirmation", "reopen", "release", "mark_fake", "drop_duplicate":
		return "orders.confirm"
	case "confirm_transfer", "remind_transfer", "switch_cod", "request_prepay", "refund", "compensation":
		return "money.transfers"
	default: // process, ship, deliver, refuse, return, exchange, lost
		return "orders.fulfil"
	}
}

var stepPath = regexp.MustCompile(`^/api/v1/admin/orders/[^/]+/actions/([^/]+)$`)

// RequiredPermissions is what a request needs: an empty list means any signed-in member, and
// listed false means no rule names the route, so it is closed to members.
func RequiredPermissions(method, path string) (need []string, listed bool) {
	if method == http.MethodPost {
		if m := stepPath.FindStringSubmatch(path); m != nil {
			return []string{StepPermission(m[1])}, true
		}
	}
	for _, ru := range rules {
		if ru.method == method && ru.path.MatchString(path) {
			return ru.any, true
		}
	}
	return nil, false
}

// ErrMemberStopped: the member's account was stopped or removed; their token no longer works.
var ErrMemberStopped = errors.New("member stopped")

// ErrStoreSuspended: the platform admin stopped the whole store; every sign-in of it stops working.
var ErrStoreSuspended = errors.New("store suspended")

// ErrSubscriptionEnded: the free week or the paid period ended unpaid (owner 2026-12-11): only the
// subscription page and the account work until a payment.
var ErrSubscriptionEnded = errors.New("subscription ended")

// EndedMsg is the answer to every other request of a store whose subscription ended.
const EndedMsg = "انتهى اشتراك المتجر. ادفع الاشتراك لإعادة تشغيل المتجر."

// openWhileEnded are the routes a store whose subscription ended still uses: paying, the account,
// the live stream (it reopens everything at once after the payment).
var openWhileEnded = []string{"/api/v1/admin/subscription", "/api/v1/admin/subscription/pay", "/api/v1/admin/subscription/payments",
	"/api/v1/auth/me", "/api/v1/auth/profile", "/api/v1/auth/password/change", "/api/v1/auth/email/change", "/api/v1/events"}

func openRoute(path string) bool {
	return slices.Contains(openWhileEnded, strings.TrimSuffix(path, "/"))
}

// SuspendedMsg is shown to a stopped store's team.
const SuspendedMsg = "تم إيقاف هذا المتجر من إدارة المنصة. للاستفسار تواصل مع دعم CoCo Orders."

type permsKey struct{}

// PermissionStore reads a member's permissions (PGStore implements it).
type PermissionStore interface {
	PermissionsOf(ctx context.Context, tid, uid uuid.UUID) ([]string, error)
}

// passwordClock knows when a user last changed the password (PGStore.SignedInBefore).
type webClock interface {
	SignedInElsewhere(ctx context.Context, tid, uid uuid.UUID, iat int64) (bool, error)
}

type passwordClock interface {
	SignedInBefore(ctx context.Context, tid, uid uuid.UUID, iat int64) (bool, error)
}

// staleSession reports a dashboard sign-in made before the user's last password change: it no longer
// works (owner, 2026-12-03: a new password signs out every browser). CoCo Pay phone keys are not
// sign-ins and keep working, so payments keep being confirmed.
func staleSession(ctx context.Context, store any, c Claims, tid uuid.UUID) (bool, error) {
	pc, ok := store.(passwordClock)
	if !ok || c.DeviceID != "" {
		return false, nil
	}
	uid, err := uuid.Parse(c.UserID)
	if err != nil {
		return false, nil
	}
	old, err := pc.SignedInBefore(ctx, tid, uid, c.IssuedAt)
	if err != nil || old {
		return old, err
	}
	if web, ok := store.(webClock); ok && c.Web {
		return web.SignedInElsewhere(ctx, tid, uid, c.IssuedAt)
	}
	return false, nil
}

// refuseStale answers a stale sign-in with 401. A failed check refuses the request too (a password
// change must never be skipped), but as a server error: a 401 would sign the merchant out of every
// open page for one moment of a database restart.
func refuseStale(w http.ResponseWriter, req *http.Request, store any, c Claims, tid uuid.UUID) bool {
	stale, err := staleSession(req.Context(), store, c, tid)
	switch {
	case err != nil:
		httpx.Internal(w)
	case stale:
		httpx.Error(w, http.StatusUnauthorized, "unauthorized", passwordChangedMsg, nil)
	default:
		return false
	}
	return true
}

// passwordChangedMsg is the answer to a sign-in older than the account's last sign-in elsewhere or password change.
const passwordChangedMsg = "انتهت الجلسة: تم تسجيل الدخول بهذا الحساب من جهاز آخر، أو تغيّرت كلمة المرور. سجّل الدخول مرة أخرى."

// liveSignIn refuses a sign-in older than the last password change, of a stopped member or of a
// suspended store, and returns the member's permissions; false means the answer was written.
func liveSignIn(w http.ResponseWriter, req *http.Request, store PermissionStore) ([]string, bool) {
	c, _ := ClaimsFromContext(req.Context())
	if refuseStale(w, req, store, c, TenantID(req)) {
		return nil, false
	}
	uid, _ := uuid.Parse(c.UserID)
	perms, err := store.PermissionsOf(req.Context(), TenantID(req), uid)
	switch {
	case errors.Is(err, ErrStoreSuspended) && strings.TrimSuffix(req.URL.Path, "/") == "/api/v1/auth/me":
		return nil, true // the dashboard reads why it is stopped and shows the stop screen
	case errors.Is(err, ErrStoreSuspended):
		httpx.Error(w, http.StatusForbidden, "store_suspended", SuspendedMsg, nil)
	case errors.Is(err, ErrSubscriptionEnded) && openRoute(req.URL.Path):
		return perms, true
	case errors.Is(err, ErrSubscriptionEnded):
		httpx.Error(w, http.StatusPaymentRequired, "subscription_ended", EndedMsg, nil)
	case errors.Is(err, ErrMemberStopped):
		// A stopped member is signed out at once, not when the token ends (audit A9).
		httpx.Error(w, http.StatusUnauthorized, "unauthorized", "تم إيقاف حسابك في هذا المتجر.", nil)
	case err != nil:
		httpx.Internal(w)
	default:
		return perms, true
	}
	return nil, false
}

// RequireLiveSignIn guards the signed-in routes outside /admin (profile, live events): the same
// sign-in checks as RequirePermissions, with no route permission needed.
func RequireLiveSignIn(store PermissionStore) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			if perms, ok := liveSignIn(w, req, store); ok {
				// The permissions too, so the live stream sends a member only what they may see (auth.Can).
				next.ServeHTTP(w, req.WithContext(context.WithValue(req.Context(), permsKey{}, perms)))
			}
		})
	}
}

// RequirePermissions loads the member's permissions into the request and refuses a route the
// member may not use. The owner may do everything.
func RequirePermissions(store PermissionStore) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			c, _ := ClaimsFromContext(req.Context())
			perms, ok := liveSignIn(w, req, store)
			if !ok {
				return
			}
			if c.Role == "owner" {
				next.ServeHTTP(w, req)
				return
			}
			ctx := context.WithValue(req.Context(), permsKey{}, perms)
			// A CoCo Pay phone always sends what it read, whoever registered it.
			if c.DeviceID != "" && req.Method == http.MethodPost && strings.TrimSuffix(req.URL.Path, "/") == "/api/v1/admin/transfers/incoming" {
				next.ServeHTTP(w, req.WithContext(ctx))
				return
			}
			need, listed := RequiredPermissions(req.Method, strings.TrimSuffix(req.URL.Path, "/"))
			if !listed {
				httpx.Error(w, http.StatusForbidden, "forbidden", "هذا الإجراء متاح لمالك المتجر فقط.", nil)
				return
			}
			if len(need) > 0 && !slices.ContainsFunc(need, func(p string) bool { return slices.Contains(perms, p) }) {
				WriteNoPermission(w, need[0])
				return
			}
			next.ServeHTTP(w, req.WithContext(ctx))
		})
	}
}

// Can says whether the signed-in member has a permission (always true for the owner).
func Can(ctx context.Context, perm string) bool {
	if c, _ := ClaimsFromContext(ctx); c.Role == "owner" {
		return true
	}
	perms, _ := ctx.Value(permsKey{}).([]string)
	return slices.Contains(perms, perm)
}

// WriteNoPermission answers 403 with the permission's name, so the member knows what to ask for.
func WriteNoPermission(w http.ResponseWriter, perm string) {
	label := perm
	for _, p := range Permissions {
		if p.Key == perm {
			label = p.Label
		}
	}
	httpx.Error(w, http.StatusForbidden, "no_permission", "ليست لديك صلاحية «"+label+"». اطلبها من مالك المتجر.", map[string]string{"permission": perm})
}

// WriteApprovalNeeded answers a protected step a team member tried without a manager's code.
func WriteApprovalNeeded(w http.ResponseWriter) {
	httpx.Error(w, http.StatusForbidden, "approval_needed",
		"هذه العملية تحتاج كود تطبيق المصادقة من المدير. إذا لم يُربط تطبيق المصادقة بعد، اطلب من مالك المتجر ربطه من الإعدادات > تطبيق المصادقة.", nil)
}

// Role is a ready set of permissions the owner picks with one tap (then changes any switch).
// It is only a starting point: a member stores permissions, never a role.
type Role struct {
	Key         string   `json:"key"`
	Label       string   `json:"label"`
	Hint        string   `json:"hint"`
	Permissions []string `json:"permissions"`
}

var Roles = []Role{
	{"support", "خدمة العملاء", "يستقبل الطلبات ويؤكدها ويتابع العملاء ويرد على رسائلهم.",
		[]string{"orders.view", "orders.edit", "orders.confirm", "customers.view", "customers.manage", "catalog.view", "carts.view", "inbox.reply"}},
	{"warehouse", "المخزن والشحن", "يجهز الطلبات ويشحنها ويستلم المرتجعات ويدير المخزون.",
		[]string{"orders.view", "orders.fulfil", "returns.view", "returns.manage", "catalog.view", "catalog.manage"}},
	{"accounting", "المحاسبة", "يتابع التحويلات والتحصيل والتوريد.",
		[]string{"orders.view", "money.transfers", "money.collections", "returns.view", "customers.view"}},
	{"supervisor", "مشرف", "كل ما في المتجر عدا الإعدادات.",
		[]string{"orders.view", "orders.edit", "orders.confirm", "orders.fulfil", "money.transfers", "money.collections",
			"returns.view", "returns.manage", "catalog.view", "catalog.manage", "customers.view", "customers.manage",
			"discounts.manage", "carts.view", "ads.manage", "reports.view", "inbox.reply"}},
}
