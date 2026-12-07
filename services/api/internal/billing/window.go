package billing

import "time"

// How long an opened payment stays payable (owner 2026-12-07). A Fawry or Aman code is paid later
// at an outlet, so it waits 3 hours (EasyKash makes the code with the same expiry). A card, wallet
// or Apple Pay payment is done on EasyKash's page at once, so it waits only for the confirmation to
// arrive: 10 minutes. A payment paid after its window still counts (MarkPaid takes any pending one).
const (
	CashWindow    = 3 * time.Hour
	InstantWindow = 10 * time.Minute
)

func windowFor(method string) time.Duration {
	if method == "fawry" || method == "aman" {
		return CashWindow
	}
	return InstantWindow
}

// openSQL: the payment p (a table alias with a dot, or "") is unpaid and inside its window.
func openSQL(p string) string {
	return p + "status = 'pending' AND " + p + "created_at > NOW() - CASE WHEN " + p + "method IN ('fawry', 'aman') THEN INTERVAL '3 hours' ELSE INTERVAL '10 minutes' END"
}

// afterLastPaidSQL: opened after the store's last paid payment, so a payment left open before the
// store paid never keeps the page waiting. $1 is the store.
const afterLastPaidSQL = "created_at > COALESCE((SELECT MAX(paid_at) FROM subscription_payments WHERE tenant_id = $1 AND status = 'paid'), '-infinity')"
